'use strict';

/**
 * G18 AI call coach + meeting summaries (SaaS only, behind AI_ENABLED).
 *
 *   recording → transcript (provider interface, utils/call-coach/transcription.js; metered per audio minute)
 *             → grow.call_coach template (metered per token): summary, objections, next steps, script checklist, tips
 *             → talk ratio (computed from speaker-labelled segments, not by the model)
 *             → stored on the crm-call row (transcript, summary, aiCoach) or the meeting (aiSummary, aiTranscript, aiInsights)
 *             → agent action grow.call.create_followups → CRM tasks (action log + activity feed, undoable)
 *
 * Credits: both steps use the Fudge Nexa meter (ai-usage rows, monthly org allowance) like every other AI feature.
 */
const { createAiClient, renderTemplate, generateObject, creditsFor, normalizeLanguage } = require('@webfudge/ai');
const ai = require('../ai');
const { canAccess } = require('../rbac');
const { getTranscriber } = require('./transcription');
const { DEFAULT_SCRIPT, talkStats, talkHint, normalizeCoach } = require('./analysis');
const { KEY: FOLLOWUP_KEY } = require('./actions');

const CALL_UID = 'api::crm-call.crm-call';
const MEETING_UID = 'api::meeting.meeting';
const F_TRANSCRIBE = 'grow.call_transcribe';
const F_COACH = 'grow.call_coach';
const MIN_CALL_SEC = 20; // shorter calls are voicemail / hang-ups: not worth credits
const STALE_MS = 10 * 60 * 1000;

class CoachError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const relId = (v) => (v && typeof v === 'object' ? v.id ?? null : v ?? null);
const personName = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim() || u?.username || u?.email || '';

/** 'auto' → follow the transcript: Hindi transcripts get Hindi output, everything else English. */
function outputLanguage(requested, transcriptLang) {
  if (requested && requested !== 'auto') return normalizeLanguage(requested);
  return transcriptLang === 'hi' ? 'hi' : 'en';
}

async function transcribe(strapi, { orgId, userId, recordingUrl, language, call }) {
  const t = getTranscriber();
  const meter = ai.createMeter(strapi, { orgId, userId });
  await meter.check({ feature: F_TRANSCRIBE });
  const started = Date.now();
  let out;
  try {
    out = await t.transcribe({ recordingUrl, language: language || 'auto', call });
  } catch (err) {
    await meter.record({ feature: F_TRANSCRIBE, task: 'transcribe', provider: t.name, model: t.name, usage: {}, costUsd: 0, credits: 0, latencyMs: Date.now() - started, status: 'error', error: err.code || err.message });
    throw err;
  }
  const minutes = Math.max(out.durationSec || 0, 1) / 60;
  const perMin = Number(process.env.AI_TRANSCRIPTION_USD_PER_MIN) > 0 ? Number(process.env.AI_TRANSCRIPTION_USD_PER_MIN) : 0.006;
  const costUsd = Math.round(minutes * perMin * 1e6) / 1e6;
  const credits = creditsFor(costUsd, process.env);
  await meter.record({ feature: F_TRANSCRIBE, task: 'transcribe', provider: t.name, model: out.model || t.name, usage: {}, costUsd, credits, latencyMs: Date.now() - started, status: 'ok', metadata: { durationSec: out.durationSec, language: out.language } });
  return { ...out, provider: t.name, credits };
}

async function coach(strapi, { orgId, userId, transcript, language, kind }) {
  const client = createAiClient({ provider: ai.getProvider(), meter: ai.createMeter(strapi, { orgId, userId }), logger: strapi.log });
  const t = renderTemplate('grow.call_coach', { kind, steps: DEFAULT_SCRIPT, transcript: String(transcript).slice(0, 24000), today: new Date().toISOString().slice(0, 10) }, { language });
  const { object, model, credits } = await generateObject(client, { ...t, feature: F_COACH });
  return { ...normalizeCoach(object), model: model || null, credits: credits || 0 };
}

function assertEnabled() {
  if (!ai.aiEnabled()) throw new CoachError(403, 'AI_DISABLED', 'Fudge Nexa is not switched on for this workspace.');
}

function canCoach(actor, ownerIds) {
  if (actor.system) return true;
  if (canAccess(actor.ctx, 'crm', 'leads', 'write')) return true;
  return Boolean(actor.id && ownerIds.some((id) => id && String(id) === String(actor.id)));
}

async function createFollowups(strapi, { orgId, actor, sourceType, sourceId, sourceLabel, steps, assigneeId, leadCompanyId, dealId }) {
  const items = steps.filter((s) => s.owner === 'agent');
  if (!items.length) return [];
  const { getActionRunner } = require('../ai/actions');
  const record = await getActionRunner(strapi).propose({
    key: FOLLOWUP_KEY,
    actor: { ...actor, callCoach: true },
    orgId,
    input: { sourceType, sourceId, sourceLabel, items, assigneeId, leadCompanyId, dealId },
    feature: F_COACH,
    subject: leadCompanyId ? { type: 'lead_company', id: leadCompanyId } : null,
  });
  return record.result?.taskIds || [];
}

// ─── Calls ──────────────────────────────────────────────────────────────────

async function loadCall(strapi, orgId, id) {
  const c = await strapi.db.query(CALL_UID).findOne({
    where: { id, organization: orgId },
    populate: { agent: { fields: ['id', 'firstName', 'lastName', 'username', 'email'] }, leadCompany: { fields: ['id', 'companyName'] }, contact: { fields: ['id', 'firstName', 'lastName'] }, deal: { fields: ['id', 'name'] } },
  });
  if (!c) throw new CoachError(404, 'NOT_FOUND', 'Call not found');
  return c;
}

/** What the UI shows: transcript lines, summary and coaching for one call. */
function shapeCoach(c) {
  const coachData = c.aiCoach || null;
  return {
    callId: c.id,
    status: c.coachStatus || null,
    transcript: c.transcript || null,
    segments: Array.isArray(c.transcriptSegments) ? c.transcriptSegments : [],
    language: c.transcriptLanguage || null,
    summary: c.summary || null,
    coach: coachData,
    canAnalyze: Boolean(c.recordingUrl) && c.status === 'completed',
  };
}

async function getCoach(strapi, { orgId, callId }) {
  return shapeCoach(await loadCall(strapi, orgId, callId));
}

const inflight = new Set();

async function analyzeCall(strapi, { orgId, callId, actor, language = 'auto', force = false }) {
  assertEnabled();
  const call = await loadCall(strapi, orgId, callId);
  if (!canCoach(actor, [call.agent?.id])) throw new CoachError(403, 'FORBIDDEN', 'You can only analyze your own calls, or any call if you manage leads.');
  if (call.status !== 'completed') throw new CoachError(409, 'CALL_NOT_COMPLETED', 'Only completed calls can be analyzed.');
  if (!call.recordingUrl && !call.transcript) throw new CoachError(409, 'NO_RECORDING', 'This call has no recording to analyze. Turn on call recording in Settings → Calling.');
  if ((call.durationSec || 0) < MIN_CALL_SEC && !force) throw new CoachError(409, 'CALL_TOO_SHORT', `Calls under ${MIN_CALL_SEC} seconds are not analyzed.`);
  if (call.coachStatus === 'done' && !force) return shapeCoach(call);
  const fresh = call.updatedAt && Date.now() - new Date(call.updatedAt).getTime() < STALE_MS;
  if ((call.coachStatus === 'processing' && fresh) || inflight.has(`${orgId}:${callId}`)) throw new CoachError(409, 'ALREADY_RUNNING', 'This call is already being analyzed.');

  inflight.add(`${orgId}:${callId}`);
  const userId = actor.id ?? call.agent?.id ?? null;
  try {
    await strapi.db.query(CALL_UID).update({ where: { id: callId }, data: { coachStatus: 'processing' } });
    let credits = 0;
    let text = call.transcript;
    let segments = Array.isArray(call.transcriptSegments) ? call.transcriptSegments : [];
    let transcriptLang = call.transcriptLanguage || null;
    let transcriber = call.aiCoach?.transcriber || null;
    if (!text || force) {
      const tr = await transcribe(strapi, { orgId, userId, recordingUrl: call.recordingUrl, language, call });
      text = tr.text; segments = tr.segments || []; transcriptLang = tr.language || null; transcriber = tr.provider; credits += tr.credits;
      if (!String(text || '').trim()) throw new CoachError(422, 'EMPTY_TRANSCRIPT', 'No speech was found in this recording.');
    }
    const lang = outputLanguage(language, transcriptLang);
    const out = await coach(strapi, { orgId, userId, transcript: text, language: lang, kind: 'call' });
    const talk = talkStats(segments);
    const taskIds = call.aiCoach?.taskIds?.length
      ? call.aiCoach.taskIds // re-analysis never duplicates tasks
      : await createFollowups(strapi, {
        orgId, actor, sourceType: 'call', sourceId: call.id, sourceLabel: call.leadCompany?.companyName || personName(call.contact) || null,
        steps: out.nextSteps, assigneeId: call.agent?.id || actor.id, leadCompanyId: call.leadCompany?.id || null, dealId: call.deal?.id || null,
      });
    const aiCoach = {
      ...out, taskIds, talk, talkHint: talkHint(talk), language: lang, transcriber, analyzedAt: new Date().toISOString(),
      talkRatioNote: talk ? null : 'The recording has no separate agent / customer speakers, so the talk ratio is not available.',
    };
    const row = await strapi.db.query(CALL_UID).update({
      where: { id: callId },
      data: { transcript: text, transcriptSegments: segments, transcriptLanguage: transcriptLang, summary: out.summary, aiCoach, coachStatus: 'done' },
    });
    return { ...shapeCoach({ ...call, ...row }), creditsUsed: credits + (out.credits || 0) };
  } catch (err) {
    await strapi.db.query(CALL_UID).update({ where: { id: callId }, data: { coachStatus: 'failed', aiCoach: { ...(call.aiCoach || {}), error: String(err.message || err).slice(0, 300), errorCode: err.code || null } } }).catch(() => {});
    throw err;
  } finally {
    inflight.delete(`${orgId}:${callId}`);
  }
}

// ─── Meetings ───────────────────────────────────────────────────────────────

async function analyzeMeeting(strapi, { orgId, meetingId, actor, transcript, language = 'auto' }) {
  assertEnabled();
  const m = await strapi.db.query(MEETING_UID).findOne({ where: { id: meetingId, organization: orgId }, populate: { assignedTo: { fields: ['id'] }, organizer: { fields: ['id'] }, deal: { fields: ['id'] }, leadCompany: { fields: ['id', 'companyName'] } } });
  if (!m) throw new CoachError(404, 'NOT_FOUND', 'Meeting not found');
  if (!canCoach(actor, [m.assignedTo?.id, m.organizer?.id])) throw new CoachError(403, 'FORBIDDEN', 'You can only summarize your own meetings, or any meeting if you manage leads.');
  const userId = actor.id ?? null;
  let text = String(transcript || '').trim().slice(0, 60000);
  let transcriptLang = null; let credits = 0;
  if (!text) {
    if (!m.recordingUrl) throw new CoachError(400, 'NO_INPUT', 'Add a recording link to the meeting or paste the transcript.');
    const tr = await transcribe(strapi, { orgId, userId, recordingUrl: m.recordingUrl, language, call: { id: m.id } });
    text = tr.text; transcriptLang = tr.language; credits += tr.credits;
    if (!text.trim()) throw new CoachError(422, 'EMPTY_TRANSCRIPT', 'No speech was found in this recording.');
  }
  const lang = outputLanguage(language, transcriptLang || (/[\u0900-\u097F]/.test(text) ? 'hi' : 'en'));
  const out = await coach(strapi, { orgId, userId, transcript: text, language: lang, kind: 'meeting' });
  const prior = m.aiInsights?.taskIds || [];
  const taskIds = prior.length ? prior : await createFollowups(strapi, {
    orgId, actor, sourceType: 'meeting', sourceId: m.id, sourceLabel: m.title, steps: out.nextSteps,
    assigneeId: m.assignedTo?.id || m.organizer?.id || actor.id, leadCompanyId: m.leadCompany?.id || null, dealId: m.deal?.id || null,
  });
  const insights = { ...out, taskIds, language: lang, analyzedAt: new Date().toISOString() };
  const bullets = out.nextSteps.map((s) => `• ${s.title}`).join('\n');
  await strapi.db.query(MEETING_UID).update({ where: { id: m.id }, data: { aiSummary: bullets ? `${out.summary}\n\nNext steps:\n${bullets}` : out.summary, aiTranscript: text, aiInsights: insights } });
  return { meetingId: m.id, summary: out.summary, aiSummary: bullets ? `${out.summary}\n\nNext steps:\n${bullets}` : out.summary, transcript: text, insights, creditsUsed: credits + (out.credits || 0) };
}

// ─── Auto-run when a call completes ─────────────────────────────────────────

/** Registered once at bootstrap. Never throws: a failed analysis is stored on the call (coachStatus failed). */
function registerCallHook(strapi) {
  const { onCallCompleted } = require('../calling/service');
  onCallCompleted(async (s, { orgId, callId }) => {
    if (!ai.aiEnabled() || String(process.env.CALL_COACH_AUTO || '').toLowerCase() === 'false') return;
    const call = await s.db.query(CALL_UID).findOne({ where: { id: callId }, populate: { agent: { fields: ['id'] } } });
    if (!call?.recordingUrl || (call.durationSec || 0) < MIN_CALL_SEC) return; // late recordings: use the Analyze button
    try {
      await analyzeCall(s, { orgId, callId, actor: { id: call.agent?.id ?? null, orgId, system: true, ctx: { state: { orgId } } } });
    } catch (err) {
      s.log.warn(`[call-coach] auto analysis of call ${callId} failed: ${err.code || err.message}`);
    }
  });
}

module.exports = { CoachError, analyzeCall, analyzeMeeting, getCoach, shapeCoach, registerCallHook, outputLanguage, F_TRANSCRIBE, F_COACH, MIN_CALL_SEC };
