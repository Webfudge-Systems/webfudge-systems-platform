'use strict';

/**
 * Connect e-mail channels (C12, SaaS only). Auth: global jwt-auth + app-access ('connect-email' -> connect).
 * The inbound endpoint has no user: it is protected by the per-channel secret in its URL (see utils/connect-email).
 */
const { isSaas } = require('../../../utils/platform');
const { canManageOrganizationProfile } = require('../../../utils/rbac');
const E = require('../../../utils/connect-email');
const I = require('../../../utils/connect-inbox');

const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};
const intId = (v) => {
  const n = parseInt(String(v), 10);
  return Number.isNaN(n) || n <= 0 ? null : n;
};
function gate(ctx, admin = true) {
  if (!isSaas()) return ctx.notFound('Not available'), false;
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials'), false;
  if (!ctx.state.orgId) return ctx.forbidden('No active organization'), false;
  if (admin && !canManageOrganizationProfile(ctx)) return ctx.forbidden('Only organization admins can connect channels'), false;
  return true;
}
const wrap = (fn) => async (ctx) => {
  try {
    await fn(ctx);
  } catch (e) {
    if (e.status === 400) return ctx.badRequest(e.message, { code: e.code });
    if (e.status === 404) return ctx.notFound(e.message);
    if (e.status === 409) return ctx.conflict ? ctx.conflict(e.message, { code: e.code }) : ((ctx.status = 409), (ctx.body = { error: { status: 409, message: e.message, details: { code: e.code } } }));
    if (e.status === 503) { ctx.status = 503; ctx.body = { error: { status: 503, name: 'NotConfigured', message: e.message, details: { code: e.code, missing: e.missing } } }; return; }
    throw e;
  }
};

const view = (c) => ({
  id: c.id, name: c.name, provider: c.provider, address: c.externalId, status: c.status,
  lastSyncAt: c.config?.lastSyncAt || null, lastError: c.config?.lastError || null, stored: c.config?.stored || 0,
});

const inbound = async (ctx) => {
  if (!isSaas()) return ctx.notFound('Not available');
  const r = await E.handleInbound({ channelId: ctx.params.channelId, secret: ctx.params.secret, payload: ctx.request.body });
  ctx.status = r.status;
  ctx.body = r.body;
};

const status = wrap(async (ctx) => {
  if (!gate(ctx, false)) return;
  ctx.body = { data: E.status() };
});

const list = wrap(async (ctx) => {
  if (!gate(ctx, false)) return;
  const rows = await strapi.db.query(I.UID.channel).findMany({ where: { organization: ctx.state.orgId, type: 'email' }, orderBy: { id: 'asc' } });
  ctx.body = { data: rows.filter(E.handles).map(view) };
});

const oauthStart = wrap(async (ctx) => {
  if (!gate(ctx)) return;
  ctx.body = { data: E.oauthStart({ orgId: ctx.state.orgId, userId: ctx.state.user.id, provider: String(body(ctx).provider || '') }) };
});

const forwarding = wrap(async (ctx) => {
  if (!gate(ctx)) return;
  const b = body(ctx);
  const r = await E.connectForwarding({ orgId: ctx.state.orgId, address: b.address, name: b.name, fromName: b.fromName });
  ctx.status = 201;
  ctx.body = { data: { channel: view(r.channel), inboundUrl: r.inboundUrl } };
});

const rotateSecret = wrap(async (ctx) => {
  if (!gate(ctx)) return;
  ctx.body = { data: await E.rotateSecret({ orgId: ctx.state.orgId, channelId: intId(ctx.params.id) }) };
});

const sync = wrap(async (ctx) => {
  if (!gate(ctx)) return;
  const ch = await strapi.db.query(I.UID.channel).findOne({ where: { id: intId(ctx.params.id), organization: ctx.state.orgId, type: 'email' }, populate: { organization: true } });
  if (!ch || !E.MAILBOX.includes(ch.provider)) return ctx.notFound('Mailbox channel not found');
  ctx.body = { data: await E.syncChannel(ch) };
});

module.exports = () => ({ inbound, status, list, oauthStart, forwarding, rotateSecret, sync });
