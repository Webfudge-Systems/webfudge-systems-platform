'use strict';

const { isSaas } = require('../../../utils/platform');
const { canManageOrganizationProfile } = require('../../../utils/rbac');

const RAW = Symbol.for('unparsedBody');
const send = (ctx, r) => {
  ctx.status = r.status;
  ctx.body = r.body;
};

// ---- C4 onboarding (authenticated; Admin/Owner manage, any Connect member reads status) ------------
const onboarding = () => require('../../../utils/connect-whatsapp/onboarding');
const intId = (v) => {
  const n = parseInt(String(v), 10);
  return Number.isNaN(n) || n <= 0 ? null : n;
};
const input = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};
function gate(ctx, admin) {
  if (!isSaas()) return ctx.notFound('Not available'), false;
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials'), false;
  if (!ctx.state.orgId) return ctx.forbidden('No active organization'), false;
  if (admin && !canManageOrganizationProfile(ctx)) return ctx.forbidden('Only organization admins can manage WhatsApp numbers'), false;
  return true;
}
/** Runs an onboarding action; provider/validation errors become clean 4xx, never a stack trace or a credential. */
async function act(ctx, fn, status = 200) {
  try {
    ctx.body = { data: await fn() };
    ctx.status = status;
  } catch (e) {
    if (!e.status) throw e;
    ctx.status = e.status;
    ctx.body = { error: { status: e.status, name: 'OnboardingError', message: e.message, details: { code: e.code, field: e.field || null } } };
  }
}
const withChannel = (fn) => async (ctx) => {
  if (!gate(ctx, true)) return; // every per-channel action is Admin/Owner
  const id = intId(ctx.params.id);
  if (!id) return ctx.notFound('Channel not found');
  return act(ctx, () => fn({ orgId: ctx.state.orgId, id, body: input(ctx) }));
};

module.exports = {
  async status(ctx) {
    if (!gate(ctx, false)) return;
    const o = onboarding();
    const rows = await o.orgChannels(ctx.state.orgId);
    ctx.body = { data: { mode: process.env.GUPSHUP_TRANSPORT === 'mock' || process.env.NODE_ENV === 'test' ? 'mock' : 'live', providers: o.listProviders(), publicUrlConfigured: Boolean(o.webhookBase()), channels: rows.map(o.describe) } };
  },
  async validate(ctx) {
    if (!gate(ctx, true)) return;
    const b = input(ctx);
    return act(ctx, () => onboarding().validate(b.provider, b.credentials || b));
  },
  async connect(ctx) {
    if (!gate(ctx, true)) return;
    const b = input(ctx);
    return act(ctx, () => onboarding().connect({ orgId: ctx.state.orgId, provider: b.provider, name: b.name, credentials: b.credentials || b }), 201);
  },
  check: withChannel(({ orgId, id }) => onboarding().checkHealth({ orgId, id })),
  disconnect: withChannel(({ orgId, id }) => onboarding().disconnect({ orgId, id })),
  reconnect: withChannel(({ orgId, id, body }) => onboarding().reconnect({ orgId, id, credentials: body.credentials || body })),
  rotateSecret: withChannel(({ orgId, id }) => onboarding().rotateWebhookSecret({ orgId, id })),
  webhookInfo: withChannel(async ({ orgId, id }) => {
    const ch = await onboarding().ownChannel(orgId, id);
    if (!ch) throw Object.assign(new Error('Channel not found'), { status: 404, code: 'NOT_FOUND' });
    return onboarding().webhookInfo(ch);
  }),

  async webhook(ctx) {
    if (!isSaas()) return ctx.notFound();
    const { channelId, secret } = ctx.params;
    const r = await require('../../../utils/connect-whatsapp').handleWebhook({
      channelId, urlSecret: secret, rawBody: ctx.request.body?.[RAW],
      signature: ctx.get('x-gupshup-signature') || ctx.get('x-hub-signature-256'), body: ctx.request.body,
    });
    send(ctx, r);
  },

  /** Lets an operator (or Gupshup's URL check) confirm the URL + secret without sending a payload. */
  async ping(ctx) {
    if (!isSaas()) return ctx.notFound();
    const r = await require('../../../utils/connect-whatsapp').handleWebhook({ channelId: ctx.params.channelId, urlSecret: ctx.params.secret, rawBody: null, signature: null, urlOnly: true, body: { type: 'ping' } });
    if (r.status === 200) ctx.body = { ok: true };
    else send(ctx, r);
  },
};
