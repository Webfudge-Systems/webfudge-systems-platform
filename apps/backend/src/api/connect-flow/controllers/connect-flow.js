'use strict';

/** Connect chatbot flows (C13). Manager+ only. Every query filters by ctx.state.orgId. */
const { isSaas } = require('../../../utils/platform');
const { connectCan } = require('../../../utils/connect-roles');
const X = require('../../../utils/connect-inbox-ext');
const F = require('../../../utils/connect-flows');

const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};
const intId = (v) => { const n = parseInt(String(v), 10); return Number.isNaN(n) || n <= 0 ? null : n; };

/** Wraps a handler: SaaS-only, signed in, Manager+; maps service errors to HTTP. */
const guarded = (fn) => async (ctx) => {
  if (!isSaas()) return ctx.notFound('Not available');
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
  if (!ctx.state.orgId) return ctx.forbidden('No active organization');
  const role = await X.resolveRole(ctx);
  if (!connectCan(role, 'templates')) return ctx.forbidden('Requires manager access');
  try {
    const data = await fn(ctx, ctx.state.orgId, intId(ctx.params.id));
    if (data !== undefined) ctx.body = { data };
  } catch (e) {
    if (!e.status) throw e;
    ctx.status = e.status;
    ctx.body = { data: null, error: { status: e.status, name: 'FlowError', message: e.message, details: { code: e.code, limit: e.limit, problems: e.problems } } };
  }
};

module.exports = {
  templates: guarded(async () => F.templates.TEMPLATES.map((t) => ({ key: t.key, name: t.name, description: t.description, trigger: t.trigger, graph: t.graph }))),
  fields: guarded(async (ctx, orgId) => F.fieldCatalog(orgId)),
  list: guarded(async (ctx, orgId) => F.list(orgId)),
  create: guarded(async (ctx, orgId) => F.create(orgId, body(ctx))),
  get: guarded(async (ctx, orgId, id) => F.get(orgId, id)),
  update: guarded(async (ctx, orgId, id) => F.update(orgId, id, body(ctx))),
  remove: guarded(async (ctx, orgId, id) => F.remove(orgId, id)),
  publish: guarded(async (ctx, orgId, id) => F.publish(orgId, id)),
  unpublish: guarded(async (ctx, orgId, id) => F.unpublish(orgId, id)),
  sessions: guarded(async (ctx, orgId, id) => F.sessionsOf(orgId, id, ctx.query)),
  validate: guarded(async (ctx) => ({ problems: F.core.validateGraph(body(ctx).graph, { trigger: body(ctx).trigger }) })),
  test: guarded(async (ctx) => { const b = body(ctx); return F.dryRun({ graph: b.graph, state: b.state, input: b.input, simulate: b.simulate, mocks: b.mocks }); }),
};
