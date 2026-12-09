'use strict';

/**
 * G18 AI call coach. SaaS only (404 on Internal) and only when AI_ENABLED=true.
 *   GET  /crm-call-coach/status                 → is it on, which transcriber, languages, the default script
 *   GET  /crm-call-coach/calls/:id              → transcript, summary and coaching of one call
 *   POST /crm-call-coach/calls/:id/analyze      → {language?: auto|en|hi, force?} transcribe + summarize + coach + follow-up tasks
 *   POST /crm-call-coach/meetings/:id/analyze   → {transcript?, language?} fills meeting aiSummary / aiTranscript / aiInsights
 */
const { isSaas } = require('../../../utils/platform');
const ai = require('../../../utils/ai');
const svc = require('../../../utils/call-coach/service');
const { getTranscriber } = require('../../../utils/call-coach/transcription');
const { DEFAULT_SCRIPT } = require('../../../utils/call-coach/analysis');
const { actorFromCtx } = require('../../../utils/ai/actions');

const intOrNull = (v) => (v != null && /^\d+$/.test(String(v)) ? Number(v) : null);
const LANGS = ['auto', 'en', 'hi'];

function notFound(ctx) {
  ctx.status = 404;
  ctx.body = { data: null, error: { status: 404, name: 'NotFoundError', message: 'Not Found' } };
}

const run = (fn) => async (ctx) => {
  if (!isSaas()) return notFound(ctx);
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
  if (!ctx.state.orgId) return ctx.forbidden('No active organization');
  try {
    await fn(ctx);
  } catch (err) {
    if (err instanceof svc.CoachError) {
      ctx.status = err.status;
      ctx.body = { data: null, error: { status: err.status, name: 'CallCoachError', message: err.message, details: { code: err.code, ...(err.details || {}) } } };
      return;
    }
    if (err?.code === 'TRANSCRIPTION_NOT_CONFIGURED') {
      ctx.status = 503;
      ctx.body = { data: null, error: { status: 503, name: 'CallCoachError', message: err.message, details: { code: err.code } } };
      return;
    }
    ai.sendAiError(ctx, err);
  }
};

const langOf = (b) => (LANGS.includes(b?.language) ? b.language : 'auto');

module.exports = {
  status: run(async (ctx) => {
    const t = getTranscriber();
    ctx.body = { data: { enabled: ai.aiEnabled(), transcriber: { name: t.name, configured: t.configured !== false }, languages: LANGS, script: DEFAULT_SCRIPT, minCallSeconds: svc.MIN_CALL_SEC } };
  }),

  getCall: run(async (ctx) => {
    ctx.body = { data: await svc.getCoach(strapi, { orgId: ctx.state.orgId, callId: intOrNull(ctx.params.id) || 0 }) };
  }),

  analyzeCall: run(async (ctx) => {
    if (!ai.requireAiEnabled(ctx)) return;
    const b = ctx.request.body || {};
    ctx.body = { data: await svc.analyzeCall(strapi, { orgId: ctx.state.orgId, callId: intOrNull(ctx.params.id) || 0, actor: actorFromCtx(ctx), language: langOf(b), force: b.force === true }) };
  }),

  analyzeMeeting: run(async (ctx) => {
    if (!ai.requireAiEnabled(ctx)) return;
    const b = ctx.request.body || {};
    ctx.body = { data: await svc.analyzeMeeting(strapi, { orgId: ctx.state.orgId, meetingId: intOrNull(ctx.params.id) || 0, actor: actorFromCtx(ctx), transcript: typeof b.transcript === 'string' ? b.transcript : '', language: langOf(b) }) };
  }),
};
