'use strict';

/**
 * Connect AI agent API (C14). Settings, knowledge sources and the sandbox are Admin/Owner (Connect `settings` area)
 * and need the Business plan feature connect.ai. Draft / take-over / give-back are for any inbox agent.
 * Every query filters by ctx.state.orgId.
 */
const { isSaas } = require('../../../utils/platform');
const { connectCan } = require('../../../utils/connect-roles');
const { requireFeature, hasFeature } = require('../../../utils/saas-plans');
const X = require('../../../utils/connect-inbox-ext');
const I = require('../../../utils/connect-inbox');
const ai = require('../../../utils/ai');
const A = require('../../../utils/connect-ai/agent');
const K = require('../../../utils/connect-ai/knowledge');

const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};
const intId = (v) => {
  const n = parseInt(String(v), 10);
  return Number.isNaN(n) || n <= 0 ? null : n;
};

async function gate(ctx, area, { plan = true } = {}) {
  if (!isSaas()) return ctx.notFound('Not available'), null;
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials'), null;
  if (!ctx.state.orgId) return ctx.forbidden('No active organization'), null;
  const role = await X.resolveRole(ctx);
  if (area && !connectCan(role, area)) return ctx.forbidden(`Requires ${area} access`), null;
  if (plan && !(await requireFeature(ctx, strapi, 'connect.ai'))) return null;
  return role;
}
const guarded = (area, fn, opts) => async (ctx) => {
  if (!(await gate(ctx, area, opts))) return;
  try {
    await fn(ctx, ctx.state.orgId);
  } catch (e) {
    if (e.status && e.status < 500) {
      ctx.status = e.status;
      ctx.body = { data: null, error: { status: e.status, name: 'ConnectAiError', message: e.message, details: { code: e.code || null } } };
      return;
    }
    throw e;
  }
};

module.exports = () => ({
  status: guarded('inbox', async (ctx, orgId) => {
    ctx.body = { data: { planIncluded: await hasFeature(strapi, orgId, 'connect.ai'), aiEnabled: ai.aiEnabled(), providerConfigured: ai.providerConfigured() } };
  }, { plan: false }),
  getSettings: guarded('settings', async (ctx, orgId) => { ctx.body = { data: await A.getSettings(orgId) }; }),
  saveSettings: guarded('settings', async (ctx, orgId) => { ctx.body = { data: await A.saveSettings(orgId, body(ctx)) }; }),
  usage: guarded('settings', async (ctx, orgId) => {
    const s = await ai.creditStatus(strapi, orgId);
    ctx.body = { data: { period: s.period, resetsOn: s.resetsOn, allowance: s.allowance, used: s.used, remaining: s.remaining, agent: s.byFeature.find((f) => f.feature === 'connect.agent') || { calls: 0, credits: 0 } } };
  }),
  listSources: guarded('settings', async (ctx, orgId) => { ctx.body = { data: await K.listSources(orgId) }; }),
  createSource: guarded('settings', async (ctx, orgId) => { ctx.status = 201; ctx.body = { data: await K.createSource(orgId, body(ctx)) }; }),
  updateSource: guarded('settings', async (ctx, orgId) => { ctx.body = { data: await K.updateSource(orgId, ctx.params.id, body(ctx)) }; }),
  resyncSource: guarded('settings', async (ctx, orgId) => { ctx.body = { data: await K.resync(orgId, ctx.params.id) }; }),
  removeSource: guarded('settings', async (ctx, orgId) => { ctx.body = { data: await K.removeSource(orgId, ctx.params.id) }; }),
  /** Sandbox: shows the answer, the sources and whether the agent would hand off. Sends nothing; credits are still metered. */
  test: guarded('settings', async (ctx, orgId) => {
    if (!ai.requireAiEnabled(ctx)) return;
    const b = body(ctx);
    const text = String(b.message || '').trim().slice(0, 1000);
    if (!text) return ctx.badRequest('message is required');
    const settings = A.cleanSettings(b.settings || {}, await A.getSettings(orgId)); // try unsaved settings
    const history = (Array.isArray(b.history) ? b.history : []).slice(-8).map((m) => ({ direction: m.role === 'user' ? 'inbound' : 'outbound', sender: m.role === 'user' ? null : 'ai', type: 'text', body: String(m.text || '').slice(0, 600) }));
    try {
      const r = await A.respond({ orgId, text, settings, history, dryRun: true });
      ctx.body = { data: { wouldHandOff: r.action === 'handoff', reason: r.reason, answer: r.action === 'answer' ? r.answer.answer : null, rejectedAnswer: r.action === 'handoff' ? r.answer?.answer || null : null, confidence: r.confidence ?? null, sources: r.sources, credits: r.credits, retrieved: (r.hits || []).map((h) => ({ title: h.title, score: h.score })) } };
    } catch (err) {
      ai.sendAiError(ctx, err);
    }
  }, { plan: true }),
  getConversation: guarded('inbox', async (ctx, orgId) => {
    const id = intId(ctx.params.id);
    const conv = id ? await I.loadConversation(orgId, id) : null;
    const role = await X.resolveRole(ctx);
    if (!conv || !X.canSee(role, ctx.state.user.id, conv)) return ctx.notFound('Conversation not found');
    ctx.body = { data: await A.getDraft(orgId, conv.id) };
  }, { plan: false }),
  setHandler: guarded('inbox', async (ctx, orgId) => {
    const id = intId(ctx.params.id);
    const conv = id ? await I.loadConversation(orgId, id) : null;
    const role = await X.resolveRole(ctx);
    if (!conv || !X.canSee(role, ctx.state.user.id, conv)) return ctx.notFound('Conversation not found');
    ctx.body = { data: await A.setHandler(orgId, conv.id, body(ctx).handler) };
  }, { plan: false }),
});
