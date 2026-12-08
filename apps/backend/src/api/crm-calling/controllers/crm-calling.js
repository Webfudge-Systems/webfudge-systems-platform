'use strict';

/**
 * G17 built-in calling. SaaS only: every route is a 404 on the Internal deployment.
 *   GET  /crm-calling/settings              → provider fields, my settings (secrets masked), agents
 *   PUT  /crm-calling/settings              → provider, credentials, calling number, switches (settings managers)
 *   PUT  /crm-calling/agents {userId?,phone} → the phone that rings first; own number, or anyone's for managers
 *   POST /crm-calling/call                  → click-to-call from a lead / contact / deal
 *   GET  /crm-calling/calls                 → call log (filters: leadCompanyId, contactId, dealId, agentId, direction, status)
 *   PUT  /crm-calling/calls/:id             → outcome + notes
 *   GET  /crm-calling/stats?days=30         → totals, connect rate, talk time, by agent
 *   POST /crm-calling/dnc                   → set or clear do-not-call on a lead / contact
 *   POST|GET /crm-calling/webhook/:provider/:token → provider status / inbound / recording callback (public)
 */
const { isSaas } = require('../../../utils/platform');
const { canManageAppSettings } = require('../../../utils/rbac');
const svc = require('../../../utils/calling/service');
const { getAdapter } = require('../../../utils/calling/providers');

function notFound(ctx) {
  ctx.status = 404;
  ctx.body = { data: null, error: { status: 404, name: 'NotFoundError', message: 'Not Found' } };
}

function guard(ctx) {
  if (!isSaas()) { notFound(ctx); return false; }
  if (!ctx.state.user) { ctx.unauthorized('Missing or invalid credentials'); return false; }
  if (!ctx.state.orgId) { ctx.forbidden('No active organization'); return false; }
  return true;
}

function fail(ctx, err) {
  if (err instanceof svc.CallError) {
    ctx.status = err.status;
    ctx.body = { data: null, error: { status: err.status, name: 'CallingError', message: err.message, details: { code: err.code, ...(err.details || {}) } } };
    return;
  }
  throw err;
}

const wrap = (fn) => async (ctx) => {
  try { await fn(ctx); } catch (err) { fail(ctx, err); }
};
const intOrNull = (v) => (v != null && /^\d+$/.test(String(v)) ? Number(v) : null);

module.exports = {
  settings: wrap(async (ctx) => {
    if (!guard(ctx)) return;
    const orgId = ctx.state.orgId;
    const canManage = canManageAppSettings(ctx);
    const [cfg, agents] = await Promise.all([svc.getConfig(strapi, orgId), svc.listAgents(strapi, orgId)]);
    ctx.body = {
      data: {
        canManage,
        providers: svc.PROVIDERS.map((p) => ({ name: p, label: getAdapter(p).label, fields: getAdapter(p).fields })),
        outcomes: svc.OUTCOMES.map((value) => ({ value, label: svc.OUTCOME_LABEL[value] })),
        // Only managers see the provider setup; everyone sees whether calling is on and their own number.
        enabled: !!cfg?.enabled,
        config: canManage ? svc.publicConfig(cfg) : null,
        myPhone: agents.find((a) => a.userId === ctx.state.user.id)?.phone || '',
        agents: canManage ? agents : agents.filter((a) => a.userId === ctx.state.user.id),
      },
    };
  }),

  saveSettings: wrap(async (ctx) => {
    if (!guard(ctx)) return;
    if (!canManageAppSettings(ctx)) return ctx.forbidden('Only people who manage Grow settings can change calling');
    const row = await svc.saveConfig(strapi, ctx.state.orgId, ctx.request.body || {});
    ctx.body = { data: svc.publicConfig(row) };
  }),

  saveAgent: wrap(async (ctx) => {
    if (!guard(ctx)) return;
    const b = ctx.request.body || {};
    const userId = intOrNull(b.userId) ?? ctx.state.user.id;
    if (userId !== ctx.state.user.id && !canManageAppSettings(ctx)) return ctx.forbidden('You can only change your own number');
    ctx.body = { data: { userId, phone: await svc.setAgentPhone(strapi, ctx.state.orgId, userId, b.phone) } };
  }),

  call: wrap(async (ctx) => {
    if (!guard(ctx)) return;
    const b = ctx.request.body || {};
    const call = await svc.placeCall(strapi, { orgId: ctx.state.orgId, userId: ctx.state.user.id, leadCompanyId: intOrNull(b.leadCompanyId), contactId: intOrNull(b.contactId), dealId: intOrNull(b.dealId) });
    ctx.status = 201;
    ctx.body = { data: call };
  }),

  calls: wrap(async (ctx) => {
    if (!guard(ctx)) return;
    const r = await svc.listCalls(strapi, ctx.state.orgId, ctx.query || {});
    ctx.body = { data: r.calls, meta: { total: r.total, page: r.page, pageSize: r.pageSize } };
  }),

  getCall: wrap(async (ctx) => {
    if (!guard(ctx)) return;
    ctx.body = { data: svc.shape(await svc.loadCall(strapi, ctx.state.orgId, intOrNull(ctx.params.id) || 0)) };
  }),

  saveOutcome: wrap(async (ctx) => {
    if (!guard(ctx)) return;
    const b = ctx.request.body || {};
    ctx.body = { data: await svc.saveOutcome(strapi, { orgId: ctx.state.orgId, callId: intOrNull(ctx.params.id) || 0, outcome: b.outcome, notes: b.notes }) };
  }),

  stats: wrap(async (ctx) => {
    if (!guard(ctx)) return;
    ctx.body = { data: await svc.stats(strapi, ctx.state.orgId, ctx.query?.days) };
  }),

  dnc: wrap(async (ctx) => {
    if (!guard(ctx)) return;
    const b = ctx.request.body || {};
    const leadCompanyId = intOrNull(b.leadCompanyId);
    const contactId = intOrNull(b.contactId);
    if (!leadCompanyId && !contactId) return ctx.badRequest('leadCompanyId or contactId is required');
    ctx.body = { data: { doNotCall: await svc.setDoNotCall(strapi, ctx.state.orgId, { leadCompanyId, contactId, value: b.value !== false }) } };
  }),

  /** Public. The secret in the URL picks the org; the provider's own account id is checked on top. */
  async webhook(ctx) {
    if (!isSaas()) return notFound(ctx);
    try {
      const r = await svc.handleWebhook(strapi, { provider: String(ctx.params.provider || ''), token: String(ctx.params.token || ''), query: ctx.query || {}, body: ctx.request.body || {} });
      ctx.body = { ok: true, ...r };
    } catch (err) {
      if (err instanceof svc.CallError && err.status === 404) return notFound(ctx);
      fail(ctx, err);
    }
  },
};
