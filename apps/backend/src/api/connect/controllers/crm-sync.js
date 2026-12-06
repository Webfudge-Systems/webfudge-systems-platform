'use strict';

/**
 * Connect C9 (SaaS only): one-click chat-to-lead/deal, link, search, CRM sync settings.
 * Creating or linking Grow records needs Grow write access (leads / deals); anyone else only sees the read-only panel.
 */
const { isSaas } = require('../../../utils/platform');
const { canAccess } = require('../../../utils/rbac');
const { connectCan } = require('../../../utils/connect-roles');
const I = require('../../../utils/connect-inbox');
const X = require('../../../utils/connect-inbox-ext');
const S = require('../../../utils/connect-crm-sync');

const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};
const intId = (v) => {
  const n = parseInt(String(v), 10);
  return Number.isNaN(n) || n <= 0 ? null : n;
};

async function gateRole(ctx, area) {
  if (!isSaas()) return ctx.notFound('Not available'), null;
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials'), null;
  if (!ctx.state.orgId) return ctx.forbidden('No active organization'), null;
  const role = await X.resolveRole(ctx);
  if (area && !connectCan(role, area)) return ctx.forbidden(`Requires ${area} access`), null;
  return role;
}

/** Conversation the caller may open (agents: mine + unassigned). */
async function visible(ctx, role) {
  const id = intId(ctx.params.id);
  const c = id ? await I.loadConversation(ctx.state.orgId, id) : null;
  return c && X.canSee(role, ctx.state.user.id, c) ? c : null;
}

async function act(ctx, modules, fn) {
  const role = await gateRole(ctx);
  if (!role) return;
  if (!(await visible(ctx, role))) return ctx.notFound('Conversation not found');
  for (const m of modules) if (!canAccess(ctx, 'crm', m, 'write')) return ctx.forbidden(`You need write access to Grow ${m} to do this`);
  try {
    const out = await fn({ orgId: ctx.state.orgId, conversationId: intId(ctx.params.id), userId: ctx.state.user.id });
    ctx.status = out.created ? 201 : 200;
    ctx.body = { data: out };
  } catch (e) {
    if (e.status === 400) return ctx.badRequest(e.message);
    if (e.status === 404) return ctx.notFound(e.message);
    throw e;
  }
}

const createLead = (ctx) => act(ctx, ['leads'], (a) => S.createLead(a));
const createDeal = (ctx) => act(ctx, ['leads', 'deals'], (a) => S.createDeal(a));
const link = (ctx) => {
  const b = body(ctx);
  const mods = [b.dealId ? 'deals' : null, b.leadCompanyId || b.contactId ? 'leads' : null].filter(Boolean);
  return act(ctx, mods.length ? mods : ['leads'], (a) => S.linkRecord({ ...a, leadCompanyId: b.leadCompanyId, contactId: b.contactId, dealId: b.dealId }));
};

async function search(ctx) {
  if (!(await gateRole(ctx))) return;
  const access = { leads: canAccess(ctx, 'crm', 'leads'), contacts: canAccess(ctx, 'crm', 'contacts'), deals: canAccess(ctx, 'crm', 'deals') };
  ctx.body = { data: await S.search({ orgId: ctx.state.orgId, term: ctx.query.q, access }) };
}

async function getSettings(ctx) {
  if (!(await gateRole(ctx))) return;
  ctx.body = { data: await S.getSettings(ctx.state.orgId) };
}
async function updateSettings(ctx) {
  if (!(await gateRole(ctx, 'settings'))) return;
  try {
    ctx.body = { data: await S.saveSettings(ctx.state.orgId, body(ctx)) };
  } catch (e) {
    if (e.status === 400) return ctx.badRequest(e.message);
    throw e;
  }
}

module.exports = () => ({ createLead, createDeal, link, search, getSettings, updateSettings });
