'use strict';

/**
 * Connect AI features API (C15). Roles: summary/sentiment = inbox agents (only on conversations they may see),
 * writer + send time = Manager+ (Connect `campaigns` area), alerts = Manager+ (`analytics` area).
 * Model calls need the Business plan feature connect.ai and are metered against the org's AI credits; the
 * stored reads, send time and heuristic sentiment are free. Every query filters by ctx.state.orgId.
 */
const { isSaas } = require('../../../utils/platform');
const { connectCan } = require('../../../utils/connect-roles');
const { requireFeature } = require('../../../utils/saas-plans');
const X = require('../../../utils/connect-inbox-ext');
const I = require('../../../utils/connect-inbox');
const ai = require('../../../utils/ai');
const F = require('../../../utils/connect-ai/features');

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
  const role = await gate(ctx, area, opts);
  if (!role) return;
  try {
    await fn(ctx, ctx.state.orgId, role);
  } catch (e) {
    if (e.code && String(e.code).startsWith('AI_') && !e.status) return ai.sendAiError(ctx, e);
    if (e.status && e.status < 500 && !String(e.code || '').startsWith('AI_')) {
      ctx.status = e.status;
      ctx.body = { data: null, error: { status: e.status, name: 'ConnectAiError', message: e.message, details: { code: e.code || null } } };
      return;
    }
    if (e.code && String(e.code).startsWith('AI_')) return ai.sendAiError(ctx, e);
    throw e;
  }
};

async function visibleConversation(ctx, orgId, role) {
  const id = intId(ctx.params.id);
  const conv = id ? await I.loadConversation(orgId, id) : null;
  if (!conv || !X.canSee(role, ctx.state.user.id, conv)) {
    ctx.notFound('Conversation not found');
    return null;
  }
  return conv;
}

module.exports = () => ({
  writerGenerate: guarded('campaigns', async (ctx, orgId) => {
    if (!ai.requireAiEnabled(ctx)) return;
    try {
      ctx.body = { data: await F.writeCopy(body(ctx), { client: ai.clientFor(strapi, ctx) }) };
    } catch (err) {
      if (err.status === 400) throw err;
      ai.sendAiError(ctx, err);
    }
  }),
  sendTime: guarded('campaigns', async (ctx, orgId) => {
    const b = body(ctx);
    const ids = Array.isArray(b.contactIds) ? b.contactIds : b.contactId != null ? [b.contactId] : [];
    ctx.body = { data: await F.bestSendTime(orgId, { contactIds: ids, timeZone: b.timeZone || undefined }) };
  }, { plan: false }),
  alerts: guarded('analytics', async (ctx, orgId, role) => {
    ctx.body = { data: await F.listAlerts(orgId, (c) => X.canSee(role, ctx.state.user.id, c)) };
  }, { plan: false }),
  getSummary: guarded('inbox', async (ctx, orgId, role) => {
    const conv = await visibleConversation(ctx, orgId, role);
    if (conv) ctx.body = { data: F.publicSummary(F.metaOf(conv, 'summary')) };
  }, { plan: false }),
  makeSummary: guarded('inbox', async (ctx, orgId, role) => {
    const conv = await visibleConversation(ctx, orgId, role);
    if (!conv || !ai.requireAiEnabled(ctx)) return;
    try {
      ctx.body = { data: await F.summarize(orgId, conv, { client: ai.clientFor(strapi, ctx), trigger: 'manual' }) };
    } catch (err) {
      if (err.status === 400) throw err;
      ai.sendAiError(ctx, err);
    }
  }),
  getSentiment: guarded('inbox', async (ctx, orgId, role) => {
    const conv = await visibleConversation(ctx, orgId, role);
    if (conv) ctx.body = { data: F.publicSentiment(F.metaOf(conv, 'sentiment')) };
  }, { plan: false }),
  analyzeSentiment: guarded('inbox', async (ctx, orgId, role) => {
    const conv = await visibleConversation(ctx, orgId, role);
    if (!conv || !ai.requireAiEnabled(ctx)) return;
    try {
      ctx.body = { data: (await F.analyzeWithAi(orgId, conv, { client: ai.clientFor(strapi, ctx) })).sentiment };
    } catch (err) {
      ai.sendAiError(ctx, err);
    }
  }),
});
