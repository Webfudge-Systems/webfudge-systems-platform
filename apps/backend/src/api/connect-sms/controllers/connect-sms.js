'use strict';

/**
 * Connect SMS channels (C12, SaaS only). Auth: global jwt-auth + app-access ('connect-sms' -> connect).
 * The webhook has no user: it is protected by the per-channel secret in its URL (see utils/connect-sms).
 */
const { isSaas } = require('../../../utils/platform');
const { canManageOrganizationProfile } = require('../../../utils/rbac');
const S = require('../../../utils/connect-sms');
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
    throw e;
  }
};

const view = (c) => ({ id: c.id, name: c.name, senderId: c.externalId, status: c.status, country: c.config?.country || 'IN', allowFreeForm: Boolean(c.config?.allowFreeForm), templates: S.templatesOf(c).length });

const webhook = async (ctx) => {
  if (!isSaas()) return ctx.notFound('Not available');
  const r = await S.handleWebhook({ channelId: ctx.params.channelId, secret: ctx.params.secret, params: { ...(ctx.query || {}), ...(ctx.request.body && typeof ctx.request.body === 'object' ? ctx.request.body : {}) } });
  ctx.status = r.status;
  ctx.body = r.body;
};

const status = wrap(async (ctx) => {
  if (!gate(ctx, false)) return;
  ctx.body = { data: S.status() };
});

const list = wrap(async (ctx) => {
  if (!gate(ctx, false)) return;
  const rows = await strapi.db.query(I.UID.channel).findMany({ where: { organization: ctx.state.orgId, type: 'sms' }, orderBy: { id: 'asc' } });
  ctx.body = { data: rows.filter(S.handles).map(view) };
});

const connect = wrap(async (ctx) => {
  if (!gate(ctx)) return;
  const b = body(ctx);
  const r = await S.connect({ orgId: ctx.state.orgId, name: b.name, creds: { userId: b.userId, password: b.password, senderId: b.senderId, principalEntityId: b.principalEntityId }, country: b.country, allowFreeForm: b.allowFreeForm });
  ctx.status = 201;
  ctx.body = { data: { channel: view(r.channel), webhookUrl: r.webhookUrl } };
});

const rotateSecret = wrap(async (ctx) => {
  if (!gate(ctx)) return;
  ctx.body = { data: await S.rotateSecret({ orgId: ctx.state.orgId, channelId: intId(ctx.params.id) }) };
});

const templates = wrap(async (ctx) => {
  if (!gate(ctx, false)) return;
  const ch = await strapi.db.query(I.UID.channel).findOne({ where: { id: intId(ctx.params.id), organization: ctx.state.orgId, type: 'sms' } });
  if (!ch) return ctx.notFound('SMS channel not found');
  ctx.body = { data: S.templatesOf(ch) };
});

const addTemplate = wrap(async (ctx) => {
  if (!gate(ctx)) return;
  const b = body(ctx);
  ctx.status = 201;
  ctx.body = { data: await S.addTemplate({ orgId: ctx.state.orgId, channelId: intId(ctx.params.id), id: b.id, name: b.name, body: b.body, category: b.category }) };
});

const removeTemplate = wrap(async (ctx) => {
  if (!gate(ctx)) return;
  ctx.body = { data: await S.removeTemplate({ orgId: ctx.state.orgId, channelId: intId(ctx.params.id), id: ctx.params.tid }) };
});

module.exports = () => ({ webhook, status, list, connect, rotateSecret, templates, addTemplate, removeTemplate });
