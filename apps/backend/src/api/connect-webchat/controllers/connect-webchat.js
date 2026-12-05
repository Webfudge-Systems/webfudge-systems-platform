'use strict';

/**
 * Connect website chat (C11). Public endpoints answer JSON only, never cache, and reflect CORS only for the
 * origins the widget's allow-list accepts (checked in utils/connect-webchat.js). Browsers call them as "simple"
 * CORS requests (text/plain body, token in the body / query) so no preflight is needed.
 */
const { isSaas } = require('../../../utils/platform');
const { canManageOrganizationProfile } = require('../../../utils/rbac');
const W = require('../../../utils/connect-webchat');

const clientIp = (ctx) => (String(ctx.request.headers['x-forwarded-for'] || '').split(',')[0].trim() || ctx.request.ip || '').slice(0, 64);
const ctxInfo = (ctx) => ({ origin: ctx.request.headers.origin, referer: ctx.request.headers.referer, ip: clientIp(ctx) });

function bodyOf(ctx) {
  const b = ctx.request.body;
  if (typeof b === 'string') {
    try {
      const j = JSON.parse(b);
      return j && typeof j === 'object' ? j : {};
    } catch {
      return {};
    }
  }
  return b && typeof b === 'object' && !Array.isArray(b) ? b : {};
}

function cors(ctx) {
  const origin = ctx.request.headers.origin;
  ctx.set('Cache-Control', 'no-store');
  ctx.set('X-Content-Type-Options', 'nosniff');
  ctx.set('Vary', 'Origin');
  if (origin) ctx.set('Access-Control-Allow-Origin', origin);
}

/** Wrap a public handler: SaaS only, uniform errors, CORS headers also on errors. */
const pub = (fn) => async (ctx) => {
  if (!isSaas()) return ctx.notFound('Not available');
  cors(ctx);
  try {
    await fn(ctx);
  } catch (e) {
    if (!(e instanceof W.WebchatError)) {
      strapi.log.error(`[connect-webchat] ${e?.stack || e}`);
      ctx.status = 500;
      ctx.body = { ok: false, error: { status: 500, code: 'SERVER_ERROR', message: 'Something went wrong' } };
      return;
    }
    if (e.retryAfterSec) ctx.set('Retry-After', String(e.retryAfterSec));
    ctx.status = e.status;
    ctx.body = { ok: false, error: { status: e.status, code: e.code || 'ERROR', message: e.message } };
  }
};

const config = pub(async (ctx) => {
  const { ch, config: cfg } = await W.channelByKey(ctx.query.key, ctxInfo(ctx));
  ctx.body = { ok: true, data: W.publicConfig(ch, cfg) };
});

const session = pub(async (ctx) => {
  const b = bodyOf(ctx);
  const out = await W.startSession({ key: b.key, input: b, ...ctxInfo(ctx) });
  ctx.status = 201;
  ctx.body = { ok: true, data: { token: out.token, online: out.online } };
});

const poll = pub(async (ctx) => {
  const { conv, orgId } = await W.authVisitor(ctx.query.token, ctxInfo(ctx));
  ctx.body = { ok: true, data: await W.fetchMessages(conv, orgId, Number(ctx.query.after) || 0) };
});

const send = pub(async (ctx) => {
  const b = bodyOf(ctx);
  const out = await W.sendVisitorMessage({ token: b.token, body: b.body, clientId: b.clientId, payload: b.payload, ...ctxInfo(ctx) });
  ctx.status = 201;
  ctx.body = { ok: true, data: out.message };
});

async function stream(ctx) {
  if (!isSaas()) return ctx.notFound('Not available');
  let auth;
  try {
    auth = await W.authVisitor(ctx.query.token, ctxInfo(ctx));
  } catch (e) {
    return pub(async () => { throw e; })(ctx);
  }
  const origin = ctx.request.headers.origin;
  ctx.respond = false;
  const res = ctx.res;
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no', 'X-Content-Type-Options': 'nosniff',
    ...(origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
  });
  res.write('retry: 3000\nevent: ready\ndata: {}\n\n');
  const write = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const off = await W.openStream({ conv: auth.conv, orgId: auth.orgId, after: Number(ctx.query.after) || 0, write });
  const beat = setInterval(() => res.write(': ping\n\n'), 20000);
  const close = () => {
    clearInterval(beat);
    off();
  };
  ctx.req.on('close', close);
  res.on('error', close);
}

// ---- admin settings (JWT + org; Admin/Owner) ---------------------------------------------------
function admin(fn) {
  return async (ctx) => {
    if (!isSaas()) return ctx.notFound('Not available');
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    if (!canManageOrganizationProfile(ctx)) return ctx.forbidden('Only organization admins can manage the chat widget');
    try {
      await fn(ctx);
    } catch (e) {
      if (!(e instanceof W.WebchatError)) throw e;
      ctx.status = e.status;
      ctx.body = { data: null, error: { status: e.status, message: e.message } };
    }
  };
}
const idOf = (ctx) => parseInt(ctx.params.id, 10) || 0;
const dataOf = (ctx) => ctx.request.body?.data || ctx.request.body || {};

module.exports = () => ({
  config, session, poll, send, stream,
  list: admin(async (ctx) => { ctx.body = { data: await W.listAdmin(ctx.state.orgId) }; }),
  create: admin(async (ctx) => { ctx.status = 201; ctx.body = { data: await W.createAdmin(ctx.state.orgId, dataOf(ctx)) }; }),
  update: admin(async (ctx) => { ctx.body = { data: await W.updateAdmin(ctx.state.orgId, idOf(ctx), dataOf(ctx)) }; }),
  rotate: admin(async (ctx) => { ctx.body = { data: await W.rotateKey(ctx.state.orgId, idOf(ctx)) }; }),
});
