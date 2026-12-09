'use strict';

/**
 * Grow G8 (SaaS only). Reading a record's chat needs Grow read access to that record type; replying needs write access.
 * Connect's own rules (consent C20, 24h window C5, claim C6) are enforced inside the shared outbound queue.
 */
const { isSaas } = require('../../../utils/platform');
const { canAccess } = require('../../../utils/rbac');
const X = require('../../../utils/connect-inbox-ext');
const G = require('../../../utils/grow-whatsapp');

const intId = (v) => {
  const n = parseInt(String(v ?? ''), 10);
  return Number.isNaN(n) || n <= 0 ? null : n;
};
const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};

function gate(ctx) {
  if (!isSaas()) return ctx.notFound('Not available'), false;
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials'), false;
  if (!ctx.state.orgId) return ctx.forbidden('No active organization'), false;
  return true;
}

const target = (src) => ({ leadCompanyId: intId(src.leadCompanyId), contactId: intId(src.contactId), dealId: intId(src.dealId) });
const moduleOf = (t) => (t.dealId ? 'deals' : t.contactId ? 'contacts' : 'leads');

function fail(ctx, e) {
  if (!e?.status || e.status >= 500) throw e;
  ctx.status = e.status;
  ctx.body = { data: null, error: { status: e.status, name: 'WhatsAppError', message: e.message, details: { code: e.code, ...(e.details || {}), ...(e.templateRequired ? { templateRequired: true, expiresAt: e.expiresAt || null } : {}) } } };
}

async function thread(ctx) {
  if (!gate(ctx)) return;
  const t = target(ctx.query);
  if (!canAccess(ctx, 'crm', moduleOf(t), 'read')) return ctx.forbidden('You do not have access to this record type');
  try {
    ctx.body = { data: await G.getThread({ orgId: ctx.state.orgId, userId: ctx.state.user.id, role: await X.resolveRole(ctx), target: t, before: intId(ctx.query.before) }) };
  } catch (e) {
    fail(ctx, e);
  }
}

async function send(ctx) {
  if (!gate(ctx)) return;
  const b = body(ctx);
  const t = target(b);
  if (!canAccess(ctx, 'crm', moduleOf(t), 'write')) return ctx.forbidden('You need write access to this record to message from it');
  try {
    const out = await G.send({ orgId: ctx.state.orgId, userId: ctx.state.user.id, role: await X.resolveRole(ctx), target: t, type: b.type, body: b.body, template: b.template, media: b.media });
    ctx.status = 201;
    ctx.body = { data: out };
  } catch (e) {
    fail(ctx, e);
  }
}

module.exports = () => ({ thread, send });
