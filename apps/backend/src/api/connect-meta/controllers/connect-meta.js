'use strict';

/**
 * Connect Instagram DM + Messenger (C10, SaaS only). Auth: global jwt-auth + app-access ('connect-meta' -> connect).
 * The webhook has no user: it is protected by the verify token (GET) and the app-secret HMAC (POST).
 */
const { isSaas } = require('../../../utils/platform');
const { canManageOrganizationProfile } = require('../../../utils/rbac');
const meta = require('../../../utils/connect-meta');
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
    if (e.status === 502) return ctx.badGateway ? ctx.badGateway(e.message) : ((ctx.status = 502), (ctx.body = { error: { status: 502, message: e.message } }));
    throw e;
  }
};

// ---- public webhook -------------------------------------------------------------------------
async function webhookVerify(ctx) {
  if (!isSaas()) return ctx.notFound('Not available');
  const challenge = meta.verifyHandshake(ctx.query);
  if (challenge === null) return ctx.forbidden('Verification failed');
  ctx.type = 'text/plain';
  ctx.body = challenge;
}

async function webhookReceive(ctx) {
  if (!isSaas()) return ctx.notFound('Not available');
  const { appSecret } = meta.cfg();
  if (!appSecret) return ctx.status = 503, ctx.body = { error: { status: 503, message: 'Webhook is not configured' } };
  const raw = ctx.request.body?.[Symbol.for('unparsedBody')];
  if (!meta.verifySignature(raw, ctx.request.headers['x-hub-signature-256'], appSecret)) return ctx.unauthorized('Invalid signature');
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return ctx.badRequest('Invalid JSON');
  }
  const result = await meta.handleWebhook(payload);
  ctx.body = { received: true, ...result };
}

// ---- admin ------------------------------------------------------------------------------------
const status = wrap(async (ctx) => {
  if (!gate(ctx, false)) return;
  ctx.body = { data: meta.status() };
});

const oauthStart = wrap(async (ctx) => {
  if (!gate(ctx)) return;
  ctx.body = { data: await meta.oauthStart({ orgId: ctx.state.orgId, userId: ctx.state.user.id, redirectUri: body(ctx).redirectUri }) };
});

const oauthComplete = wrap(async (ctx) => {
  if (!gate(ctx)) return;
  const b = body(ctx);
  ctx.body = { data: await meta.oauthComplete({ orgId: ctx.state.orgId, userId: ctx.state.user.id, code: b.code, state: b.state, redirectUri: b.redirectUri }) };
});

const connect = wrap(async (ctx) => {
  if (!gate(ctx)) return;
  const b = body(ctx);
  const channels = await meta.connectPage({ orgId: ctx.state.orgId, userId: ctx.state.user.id, selection: b.selection, pageId: b.pageId, platforms: b.platforms });
  ctx.status = 201;
  ctx.body = { data: channels };
});

const windowStatus = wrap(async (ctx) => {
  if (!gate(ctx, false)) return;
  const id = intId(ctx.params.id);
  const conv = id ? await I.loadConversation(ctx.state.orgId, id) : null;
  if (!conv) return ctx.notFound('Conversation not found');
  if (!meta.handles(conv.channel)) return (ctx.body = { data: { applicable: false } });
  const [human, auto] = [await meta.windowFor({ orgId: ctx.state.orgId, conversationId: conv.id }), await meta.windowFor({ orgId: ctx.state.orgId, conversationId: conv.id, human: false })];
  ctx.body = { data: { applicable: true, open: human.open, mode: human.mode, expiresAt: human.expiresAt, automatedOpen: auto.open, reason: human.reason || null } };
});

const merge = wrap(async (ctx) => {
  if (!gate(ctx)) return;
  const b = body(ctx);
  ctx.body = { data: await meta.mergeIdentity({ orgId: ctx.state.orgId, kind: b.kind, value: b.value, contactId: intId(b.contactId) }) };
});

module.exports = () => ({ webhookVerify, webhookReceive, status, oauthStart, oauthComplete, connect, window: windowStatus, merge });
