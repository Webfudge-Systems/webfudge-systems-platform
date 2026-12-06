'use strict';

/**
 * Connect inbox (C6, SaaS only): counts, agents, SLA/assignment settings, internal notes (+ @mentions),
 * canned replies, presence (collision indicator) and the read-only Grow side panel.
 * Auth: global jwt-auth + app-access ('inbox' prefix = connect app). Every query filters by ctx.state.orgId.
 */
const { isSaas } = require('../../../utils/platform');
const { canAccess } = require('../../../utils/rbac');
const { connectCan } = require('../../../utils/connect-roles');
const { parseMentionUserIds, notifyUsers } = require('../../../utils/notification-emitter');
const realtime = require('../../../utils/connect-realtime');
const I = require('../../../utils/connect-inbox');
const X = require('../../../utils/connect-inbox-ext');

const q = (uid) => strapi.db.query(uid);
const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};
const intId = (v) => {
  const n = parseInt(String(v), 10);
  return Number.isNaN(n) || n <= 0 ? null : n;
};
const userBrief = (u) => (u ? { id: u.id, username: u.username, firstName: u.firstName, lastName: u.lastName, email: u.email } : null);

function gate(ctx) {
  if (!isSaas()) return ctx.notFound('Not available'), false;
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials'), false;
  if (!ctx.state.orgId) return ctx.forbidden('No active organization'), false;
  return true;
}
/** @returns {Promise<string|null>} Connect role, or null after replying 403 */
async function gateRole(ctx, area) {
  if (!gate(ctx)) return null;
  const role = await X.resolveRole(ctx);
  if (area && !connectCan(role, area)) return ctx.forbidden(`Requires ${area} access`), null;
  return role;
}
async function ownConversation(ctx, role) {
  const id = intId(ctx.params.id);
  const c = id ? await I.loadConversation(ctx.state.orgId, id) : null;
  return c && X.canSee(role, ctx.state.user.id, c) ? c : null;
}

async function counts(ctx) {
  const role = await gateRole(ctx);
  if (!role) return;
  ctx.body = { data: await X.counts(ctx.state.orgId, ctx.state.user.id, role) };
}

async function agents(ctx) {
  if (!(await gateRole(ctx))) return;
  const rows = await q(X.UID.member).findMany({ where: { organization: ctx.state.orgId, isActive: true }, populate: { user: true }, limit: 1000 });
  ctx.body = { data: rows.filter((r) => r.user).map((r) => userBrief(r.user)) };
}

async function getSettings(ctx) {
  if (!(await gateRole(ctx))) return;
  const { lastAssignedUserId, ...s } = await X.getSettings(ctx.state.orgId);
  ctx.body = { data: s };
}
async function updateSettings(ctx) {
  if (!(await gateRole(ctx, 'settings'))) return;
  const { lastAssignedUserId, ...s } = await X.saveSettings(ctx.state.orgId, body(ctx));
  ctx.body = { data: s };
}

// ---- internal notes -----------------------------------------------------------------------------
const serializeNote = (n) => ({ id: n.id, body: n.body, mentions: n.mentions || [], author: userBrief(n.author), createdAt: n.createdAt });

async function listNotes(ctx) {
  const role = await gateRole(ctx);
  if (!role) return;
  const c = await ownConversation(ctx, role);
  if (!c) return ctx.notFound('Conversation not found');
  const rows = await q(X.UID.note).findMany({ where: { organization: ctx.state.orgId, conversation: c.id }, populate: { author: true }, orderBy: { id: 'asc' }, limit: 500 });
  ctx.body = { data: rows.map(serializeNote) };
}

async function createNote(ctx) {
  const role = await gateRole(ctx);
  if (!role) return;
  const c = await ownConversation(ctx, role);
  if (!c) return ctx.notFound('Conversation not found');
  const text = String(body(ctx).body || '').trim();
  if (!text) return ctx.badRequest('body is required');
  // Mentions use the platform token @[Name](user:ID); only active members of this org count.
  const members = await X.activeMemberIds(ctx.state.orgId);
  const mentions = parseMentionUserIds(text).filter((id) => members.includes(id));
  const row = await q(X.UID.note).create({ data: { body: text, mentions, conversation: c.id, author: ctx.state.user.id, organization: ctx.state.orgId } });
  const note = serializeNote({ ...row, author: ctx.state.user });
  const targets = mentions.filter((id) => id !== ctx.state.user.id);
  if (targets.length) {
    const who = [ctx.state.user.firstName, ctx.state.user.lastName].filter(Boolean).join(' ') || ctx.state.user.username;
    await notifyUsers(strapi, {
      userIds: targets, organizationId: ctx.state.orgId, type: 'mention', title: `${who} mentioned you in Connect`,
      message: text.replace(/@\[([^\]]+)\]\(user:\d+\)/g, '@$1').slice(0, 140), data: { href: `/?conversation=${c.id}`, conversationId: c.id, app: 'connect' },
    });
  }
  realtime.publish(ctx.state.orgId, { type: 'note.created', conversationId: c.id, note });
  ctx.status = 201;
  ctx.body = { data: note };
}

// ---- canned replies -----------------------------------------------------------------------------
const serializeCanned = (r) => ({ id: r.id, shortcut: r.shortcut, title: r.title || r.shortcut, body: r.body });

async function listCanned(ctx) {
  if (!(await gateRole(ctx))) return;
  const rows = await q(X.UID.canned).findMany({ where: { organization: ctx.state.orgId }, orderBy: { shortcut: 'asc' }, limit: 500 });
  ctx.body = { data: rows.map(serializeCanned) };
}

async function saveCanned(ctx, existing) {
  const role = await gateRole(ctx, 'templates'); // Manager and above manage shared replies
  if (!role) return;
  const b = body(ctx);
  const data = {};
  if (!existing || b.shortcut !== undefined) {
    const sc = X.normShortcut(b.shortcut);
    if (!X.SHORTCUT_RE.test(sc)) return ctx.badRequest('shortcut must be 1-32 letters, digits, - or _');
    const dup = await q(X.UID.canned).findOne({ where: { organization: ctx.state.orgId, shortcut: sc } });
    if (dup && dup.id !== existing?.id) return ctx.badRequest('That shortcut is already used');
    data.shortcut = sc;
  }
  if (!existing || b.body !== undefined) {
    if (!String(b.body || '').trim()) return ctx.badRequest('body is required');
    data.body = String(b.body);
  }
  if (b.title !== undefined) data.title = String(b.title).trim().slice(0, 80);
  const row = existing
    ? await q(X.UID.canned).update({ where: { id: existing.id }, data })
    : await q(X.UID.canned).create({ data: { ...data, organization: ctx.state.orgId } });
  ctx.status = existing ? 200 : 201;
  ctx.body = { data: serializeCanned(row) };
}
const createCanned = (ctx) => saveCanned(ctx, null);
async function updateCanned(ctx) {
  if (!gate(ctx)) return;
  const id = intId(ctx.params.id);
  const row = id ? await q(X.UID.canned).findOne({ where: { id, organization: ctx.state.orgId } }) : null;
  if (!row) return ctx.notFound('Canned reply not found');
  return saveCanned(ctx, row);
}
async function removeCanned(ctx) {
  if (!(await gateRole(ctx, 'templates'))) return;
  const id = intId(ctx.params.id);
  const row = id ? await q(X.UID.canned).findOne({ where: { id, organization: ctx.state.orgId } }) : null;
  if (!row) return ctx.notFound('Canned reply not found');
  await q(X.UID.canned).delete({ where: { id: row.id } });
  ctx.body = { data: { id: row.id, deleted: true } };
}
/** Preview with variables filled in for the open conversation. */
async function renderCanned(ctx) {
  const role = await gateRole(ctx);
  if (!role) return;
  const c = await ownConversation(ctx, role);
  if (!c) return ctx.notFound('Conversation not found');
  ctx.body = { data: { body: X.renderCanned(body(ctx).body, { contact: c.contact, agent: ctx.state.user }) } };
}

// ---- presence (collision indicator) ----------------------------------------------------------------
async function setPresence(ctx) {
  const role = await gateRole(ctx);
  if (!role) return;
  const c = await ownConversation(ctx, role);
  if (!c) return ctx.notFound('Conversation not found');
  try {
    ctx.body = { data: { users: X.setPresence(ctx.state.orgId, c.id, ctx.state.user, body(ctx).mode) } };
  } catch (e) {
    if (e.status === 400) return ctx.badRequest(e.message);
    throw e;
  }
}
async function getPresence(ctx) {
  const role = await gateRole(ctx);
  if (!role) return;
  const c = await ownConversation(ctx, role);
  if (!c) return ctx.notFound('Conversation not found');
  ctx.body = { data: { users: X.getPresence(ctx.state.orgId, c.id) } };
}

// ---- Grow side panel (read only, permission checked) ----------------------------------------------------
async function context(ctx) {
  const role = await gateRole(ctx);
  if (!role) return;
  const c = await ownConversation(ctx, role);
  if (!c) return ctx.notFound('Conversation not found');
  const out = { contact: null, leadCompany: null, deals: [], leadScore: null, access: { contacts: canAccess(ctx, 'crm', 'contacts'), deals: canAccess(ctx, 'crm', 'deals') } };
  if (c.contact && out.access.contacts) {
    const full = await q('api::contact.contact').findOne({ where: { id: c.contact.id, organization: ctx.state.orgId }, populate: { leadCompany: true } });
    if (full) {
      out.contact = { id: full.id, firstName: full.firstName, lastName: full.lastName, email: full.email, phone: full.phone, source: full.source, designation: full.designation || null };
      const lc = full.leadCompany;
      if (lc) {
        out.leadCompany = { id: lc.id, companyName: lc.companyName };
        out.leadScore = { score: lc.score ?? 0, aiScore: lc.aiScore ?? null, label: lc.aiScoreLabel || lc.segment || null };
      }
    }
  }
  if (c.contact && out.access.deals) {
    const deals = await q('api::deal.deal').findMany({ where: { organization: ctx.state.orgId, contact: c.contact.id }, orderBy: { id: 'desc' }, limit: 20 });
    out.deals = deals.map((d) => ({ id: d.id, name: d.name, value: d.value, stage: d.stage }));
  }
  // C9: link state + whether the caller may create/link Grow records
  out.link = await require('../../../utils/connect-crm-sync').linkState(ctx.state.orgId, c);
  out.canWrite = { leads: canAccess(ctx, 'crm', 'leads', 'write'), deals: canAccess(ctx, 'crm', 'deals', 'write') };
  ctx.body = { data: out };
}

module.exports = () => ({
  counts, agents, getSettings, updateSettings, listNotes, createNote, listCanned, createCanned, updateCanned, removeCanned, renderCanned, setPresence, getPresence, context,
});
