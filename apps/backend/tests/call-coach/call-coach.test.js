'use strict';

/**
 * G18 AI call coach over HTTP: real Strapi on a throwaway SQLite DB, MOCK AI provider, MOCK transcriber.
 * Global fetch refuses every non-local URL, so a run can never reach an LLM, a speech-to-text vendor or a telephony provider.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-call-coach-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL, CALLING_TRANSPORT: 'mock',
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', AI_ENABLED: 'true', AI_PROVIDER: 'mock', CALL_TRANSCRIPTION_PROVIDER: 'mock',
  CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'), PUBLIC_URL: 'https://api.example.test',
  DEAL_CALL_LIST_CRON: 'off', WEEKLY_STATUS_CRON: 'off',
});
for (const k of ['RESEND_API_KEY', 'REDIS_URL', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'AI_EMBEDDINGS_PROVIDER', 'AI_CREDIT_USD', 'AI_MIN_CREDITS_PER_CALL']) delete process.env[k];

const realFetch = globalThis.fetch;
globalThis.fetch = (url, opts) => {
  if (!/^http:\/\/127\.0\.0\.1[:/]/.test(String(url))) throw new Error(`blocked outbound request in test: ${url}`);
  return realFetch(url, opts);
};

let app; let base; let transcriber;
const ids = {};
const realLog = console.log;
console.log = (...a) => (process.env.TEST_VERBOSE ? realLog(...a) : undefined);

async function api(method, url, { token, body, org, form } = {}) {
  const res = await realFetch(`${base}/api${url}`, {
    method, redirect: 'manual',
    headers: { ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}) },
    body: form ? new URLSearchParams(form).toString() : body ? JSON.stringify(body) : undefined,
  });
  let json = null; try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const create = (uid, data) => app.entityService.create(uid, { data });
const as = (k) => ({ token: ids[`jwt${k}`], org: ids[`org${k}`] });
const LEAD = 'api::lead-company.lead-company';
const CALL = 'api::crm-call.crm-call';
const TASK = 'api::task.task';
const USAGE = 'api::ai.ai-usage';
const ACTION = 'api::ai.ai-action';
const MEETING = 'api::meeting.meeting';
const newCall = (data) => app.db.query(CALL).create({
  data: { organization: ids.orgA, provider: 'exotel', direction: 'outbound', status: 'completed', durationSec: 133, agent: ids.userA, leadCompany: ids.lead, deal: ids.deal, recordingUrl: 'https://recordings.example.test/rec/a.mp3', ...data },
});
const usage = (feature, orgId = ids.orgA) => app.db.query(USAGE).findMany({ where: { orgKey: orgId, feature } });

before(async () => { try {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  const { createMockTranscriber, setTranscriber } = require('../../src/utils/call-coach/transcription');
  transcriber = createMockTranscriber();
  setTranscriber(transcriber);
  require('../../src/utils/calling/transport').setTransport(require('../../src/utils/calling/transport').createMockTransport());

  const { addMember } = require('../../src/utils/saas-org');
  const [crmApp] = await app.entityService.findMany('api::app.app', { filters: { slug: 'crm' }, limit: 1 });
  assert.ok(crmApp);
  const plans = { A: 'professional', B: 'professional', C: 'free' }; // C has 0 AI credits
  for (const key of ['A', 'B', 'C']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `coach-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    await create('api::subscription.subscription', { organization: org.id, app: crmApp.id, status: 'active', planCode: plans[key], startDate: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 864e5), totalUsers: 5 });
    const u = await app.plugin('users-permissions').service('user').add({ username: `coach${key}${Date.now()}`, email: `rep-${key.toLowerCase()}@coach.test`, firstName: `Rep${key}`, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`user${key}`] = u.id;
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  ids.lead = (await create(LEAD, { companyName: 'Sharma Traders', phone: '9876543210', status: 'NEW', organization: ids.orgA })).id;
  ids.deal = (await create('api::deal.deal', { name: 'Sharma deal', organization: ids.orgA, leadCompany: ids.lead })).id;
  ids.leadC = (await create(LEAD, { companyName: 'Zero Credit Co', status: 'NEW', organization: ids.orgC })).id;
} catch (e) { process.stderr.write(`BEFORE FAILED: ${e.stack}\n`); throw e; } });

after(async () => {
  console.log = realLog;
  globalThis.fetch = realFetch;
  require('../../src/utils/calling/transport').setTransport(null);
  require('../../src/utils/call-coach/transcription').setTranscriber(null);
  if (app) await app.destroy();
  for (const s of ['', '-wal', '-shm', '-journal']) { try { fs.unlinkSync(DB_PATH + s); } catch { /* none */ } }
});

test('anonymous callers are refused; status says the mock transcriber is in use', async () => {
  for (const [m, p] of [['GET', '/crm-call-coach/status'], ['GET', '/crm-call-coach/calls/1'], ['POST', '/crm-call-coach/calls/1/analyze'], ['POST', '/crm-call-coach/meetings/1/analyze']]) {
    assert.equal((await api(m, p, { body: m === 'POST' ? {} : undefined })).status, 401, `${m} ${p}`);
  }
  const s = await api('GET', '/crm-call-coach/status', as('A'));
  assert.equal(s.status, 200);
  assert.equal(s.body.data.enabled, true);
  assert.equal(s.body.data.transcriber.name, 'mock');
  assert.equal(s.body.data.script.length, 7);
});

test('English call: transcript, summary, talk ratio, objection, script score, follow-up tasks, credits and action log', async () => {
  const call = await newCall({ providerCallId: 'en-1' });
  const r = await api('POST', `/crm-call-coach/calls/${call.id}/analyze`, { ...as('A'), body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const d = r.body.data;
  assert.equal(d.status, 'done');
  assert.equal(d.language, 'en');
  assert.match(d.transcript, /^Agent: Hello, this is Priya/m);
  assert.ok(d.segments.length >= 8 && d.segments.every((s) => ['agent', 'customer'].includes(s.speaker)));
  assert.match(d.summary, /1 concern/);
  const c = d.coach;
  assert.ok(c.talk.agentPct > 40 && c.talk.agentPct < 80 && c.talk.agentPct + c.talk.customerPct === 100, `talk ${JSON.stringify(c.talk)}`);
  assert.equal(c.objections.length, 1);
  assert.match(c.objections[0].text, /expensive/);
  assert.equal(c.objections[0].handled, true);
  assert.ok(c.scriptScore >= 85, `script score ${c.scriptScore}`);
  assert.equal(c.checklist.length, 7);
  assert.ok(c.nextSteps.length >= 1 && c.nextSteps.every((s) => s.dueInDays >= 0));
  assert.equal(c.taskIds.length, c.nextSteps.filter((s) => s.owner === 'agent').length);

  // Tasks exist, belong to org A, are assigned to the rep and linked to the lead and deal.
  const tasks = await app.db.query(TASK).findMany({ where: { id: { $in: c.taskIds } }, populate: { assignee: true, leadCompany: true, deal: true, organization: true } });
  assert.equal(tasks.length, c.taskIds.length);
  for (const t of tasks) {
    assert.equal(t.organization.id, ids.orgA);
    assert.equal(t.assignee.id, ids.userA);
    assert.equal(t.leadCompany.id, ids.lead);
    assert.equal(t.deal.id, ids.deal);
    assert.deepEqual(t.tags, ['ai-call-coach']);
  }

  // Stored on the call row and shown in the call list.
  const row = await app.db.query(CALL).findOne({ where: { id: call.id } });
  assert.equal(row.coachStatus, 'done');
  assert.equal(row.summary, d.summary);
  const list = await api('GET', '/crm-calling/calls', as('A'));
  const listed = list.body.data.find((x) => x.id === call.id);
  assert.equal(listed.coachStatus, 'done');
  assert.equal(listed.coachScore, c.scriptScore);

  // Credits: one transcription row and one coach row, both with credits; the action is in the AI action log.
  const tr = await usage('grow.call_transcribe');
  const co = await usage('grow.call_coach');
  assert.equal(tr.length, 1);
  assert.ok(tr[0].credits >= 1 && tr[0].status === 'ok');
  assert.ok(co.length >= 1 && co[0].credits >= 1);
  const acts = await app.db.query(ACTION).findMany({ where: { actionKey: 'grow.call.create_followups', orgKey: ids.orgA } });
  assert.equal(acts.length, 1);
  assert.equal(acts[0].status, 'executed');
  assert.deepEqual(acts[0].result.taskIds, c.taskIds);

  // Analyzing again is free; "force" re-runs but never duplicates the tasks.
  const again = await api('POST', `/crm-call-coach/calls/${call.id}/analyze`, { ...as('A'), body: {} });
  assert.equal(again.status, 200);
  assert.equal((await usage('grow.call_transcribe')).length, 1, 'cached result costs nothing');
  const forced = await api('POST', `/crm-call-coach/calls/${call.id}/analyze`, { ...as('A'), body: { force: true } });
  assert.equal(forced.status, 200);
  assert.equal((await usage('grow.call_transcribe')).length, 2);
  assert.equal((await app.db.query(ACTION).findMany({ where: { actionKey: 'grow.call.create_followups', orgKey: ids.orgA } })).length, 1, 'no second task batch');

  // One-click undo from the AI action log (the shared endpoint) removes the tasks again.
  const undo = await api('POST', `/ai/actions/${acts[0].id}/undo`, { ...as('A'), body: {} });
  assert.equal(undo.status, 200, JSON.stringify(undo.body));
  assert.equal(await app.db.query(TASK).count({ where: { id: { $in: c.taskIds } } }), 0, 'undo deleted the tasks');
  ids.enCall = call.id;
});

test('Hindi call: Devanagari transcript, Hindi summary, tasks created', async () => {
  const call = await newCall({ providerCallId: 'hi-1', recordingUrl: 'https://recordings.example.test/rec/hindi-1.mp3', durationSec: 95 });
  const r = await api('POST', `/crm-call-coach/calls/${call.id}/analyze`, { ...as('A'), body: { language: 'auto' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const d = r.body.data;
  assert.equal(d.language, 'hi');
  assert.match(d.transcript, /नमस्ते/);
  assert.match(d.summary, /[\u0900-\u097F]/, 'summary comes back in Hindi');
  assert.equal(d.coach.language, 'hi');
  assert.equal(d.coach.objections.length, 1);
  assert.ok(d.coach.nextSteps.length >= 1);
  assert.ok(d.coach.taskIds.length >= 1);
  // Forcing English output on a Hindi call is allowed.
  const en = await api('POST', `/crm-call-coach/calls/${call.id}/analyze`, { ...as('A'), body: { language: 'en', force: true } });
  assert.equal(en.status, 200);
  assert.match(en.body.data.summary, /concern/);
});

test('refusals: no recording, not completed, too short, other org, credits exhausted', async () => {
  const a = as('A');
  const noRec = await newCall({ providerCallId: 'x1', recordingUrl: null });
  assert.equal((await api('POST', `/crm-call-coach/calls/${noRec.id}/analyze`, { ...a, body: {} })).body.error.details.code, 'NO_RECORDING');
  const busy = await newCall({ providerCallId: 'x2', status: 'busy' });
  assert.equal((await api('POST', `/crm-call-coach/calls/${busy.id}/analyze`, { ...a, body: {} })).body.error.details.code, 'CALL_NOT_COMPLETED');
  const short = await newCall({ providerCallId: 'x3', durationSec: 5 });
  assert.equal((await api('POST', `/crm-call-coach/calls/${short.id}/analyze`, { ...a, body: {} })).body.error.details.code, 'CALL_TOO_SHORT');
  // Org B cannot read or analyze org A's call.
  assert.equal((await api('GET', `/crm-call-coach/calls/${ids.enCall}`, as('B'))).status, 404);
  assert.equal((await api('POST', `/crm-call-coach/calls/${ids.enCall}/analyze`, { ...as('B'), body: { force: true } })).status, 404);
  // Org C has a plan with zero AI credits: 402, and nothing was transcribed for it.
  const cc = await app.db.query(CALL).create({ data: { organization: ids.orgC, provider: 'exotel', direction: 'outbound', status: 'completed', durationSec: 60, agent: ids.userC, leadCompany: ids.leadC, recordingUrl: 'https://recordings.example.test/rec/c.mp3' } });
  const r = await api('POST', `/crm-call-coach/calls/${cc.id}/analyze`, { ...as('C'), body: {} });
  assert.equal(r.status, 402, JSON.stringify(r.body));
  assert.equal(r.body.error.details.code, 'AI_CREDITS_EXHAUSTED');
  assert.equal((await usage('grow.call_transcribe', ids.orgC)).length, 0);
  assert.equal((await app.db.query(CALL).findOne({ where: { id: cc.id } })).coachStatus, 'failed');
});

test('no speech-to-text vendor configured: clear 503, the call is marked failed, nothing charged', async () => {
  const { setTranscriber, createUnconfiguredTranscriber, createMockTranscriber } = require('../../src/utils/call-coach/transcription');
  setTranscriber(createUnconfiguredTranscriber());
  try {
    const call = await newCall({ providerCallId: 'nov-1' });
    const before = (await usage('grow.call_transcribe')).length;
    const r = await api('POST', `/crm-call-coach/calls/${call.id}/analyze`, { ...as('A'), body: {} });
    assert.equal(r.status, 503);
    assert.equal(r.body.error.details.code, 'TRANSCRIPTION_NOT_CONFIGURED');
    assert.equal((await app.db.query(CALL).findOne({ where: { id: call.id } })).coachStatus, 'failed');
    const rows = await usage('grow.call_transcribe');
    assert.equal(rows.length, before + 1);
    assert.equal(rows.at(-1).status, 'error');
    assert.equal(rows.at(-1).credits, 0);
    const s = await api('GET', '/crm-call-coach/status', as('A'));
    assert.equal(s.body.data.transcriber.configured, false);
  } finally {
    setTranscriber(transcriber || createMockTranscriber());
  }
});

test('recording without speaker labels: talk ratio reported as unavailable, nothing guessed', async () => {
  const { setTranscriber } = require('../../src/utils/call-coach/transcription');
  setTranscriber({ name: 'flat', configured: true, async transcribe() { return { text: 'Hello, calling from Webfudge. Thank you.', language: 'en', durationSec: 40, segments: [{ speaker: null, start: 0, end: 40, text: 'Hello, calling from Webfudge. Thank you.' }] }; } });
  try {
    const call = await newCall({ providerCallId: 'flat-1' });
    const r = await api('POST', `/crm-call-coach/calls/${call.id}/analyze`, { ...as('A'), body: {} });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.coach.talk, null);
    assert.match(r.body.data.coach.talkRatioNote, /not available/);
  } finally {
    setTranscriber(transcriber);
  }
});

test('meeting: pasted transcript fills aiSummary + insights and creates tasks; recording link is transcribed; other org gets 404', async () => {
  const m = await create(MEETING, { title: 'Demo with Rao', startTime: new Date(), organization: ids.orgA, assignedTo: ids.userA, leadCompany: ids.lead });
  assert.equal((await api('POST', `/crm-call-coach/meetings/${m.id}/analyze`, { ...as('A'), body: {} })).body.error.details.code, 'NO_INPUT');
  const text = 'Agent: Hello, calling from Webfudge about the demo.\nCustomer: Your plan is too expensive for us right now.\nAgent: I understand, we have a starter plan.\nCustomer: Okay, please send the quote tomorrow.\nAgent: I will send the quote tomorrow. Thank you!';
  const r = await api('POST', `/crm-call-coach/meetings/${m.id}/analyze`, { ...as('A'), body: { transcript: text } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const row = await app.db.query(MEETING).findOne({ where: { id: m.id } });
  assert.match(row.aiSummary, /Next steps:/);
  assert.equal(row.aiTranscript, text);
  assert.equal(row.aiInsights.objections.length, 1);
  assert.ok(row.aiInsights.taskIds.length >= 1);
  assert.equal(await app.db.query(TASK).count({ where: { id: { $in: row.aiInsights.taskIds } } }), row.aiInsights.taskIds.length);
  assert.equal((await api('POST', `/crm-call-coach/meetings/${m.id}/analyze`, { ...as('B'), body: { transcript: text } })).status, 404);

  const m2 = await create(MEETING, { title: 'Hindi check-in', startTime: new Date(), organization: ids.orgA, assignedTo: ids.userA, recordingUrl: 'https://recordings.example.test/meet/hindi-2.mp3' });
  const r2 = await api('POST', `/crm-call-coach/meetings/${m2.id}/analyze`, { ...as('A'), body: {} });
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  assert.match((await app.db.query(MEETING).findOne({ where: { id: m2.id } })).aiSummary, /[\u0900-\u097F]/);
});

test('a completed call webhook with a recording triggers the analysis automatically (mock transport, no network)', async () => {
  const a = as('A');
  const saved = await api('PUT', '/crm-calling/settings', { ...a, body: { provider: 'exotel', credentials: { accountSid: 'acme', apiKey: 'key-123456', apiToken: 'token-123456' }, virtualNumber: '+918047112233', enabled: true } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const hookPath = saved.body.data.webhookUrl.replace('https://api.example.test/api', '');
  const call = await app.db.query(CALL).create({ data: { organization: ids.orgA, provider: 'exotel', providerCallId: 'auto-1', direction: 'outbound', status: 'initiated', toNumber: '+919811122233', agent: ids.userA, leadCompany: ids.lead } });
  const r = await api('POST', hookPath, { form: { CallSid: 'auto-1', Status: 'completed', Direction: 'outbound-api', From: '+919000011111', To: '+919811122233', ConversationDuration: '90', RecordingUrl: 'https://recordings.example.test/rec/auto.mp3' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const row = await app.db.query(CALL).findOne({ where: { id: call.id } });
  assert.equal(row.coachStatus, 'done');
  assert.ok(row.aiCoach.scriptScore > 0);
  // A completed call WITHOUT a recording is left alone (the Analyze button handles late recordings).
  const c2 = await app.db.query(CALL).create({ data: { organization: ids.orgA, provider: 'exotel', providerCallId: 'auto-2', direction: 'outbound', status: 'initiated', toNumber: '+919811122233', agent: ids.userA, leadCompany: ids.lead } });
  await api('POST', hookPath, { form: { CallSid: 'auto-2', Status: 'completed', Direction: 'outbound-api', From: '+919000011111', To: '+919811122233', ConversationDuration: '90' } });
  assert.equal((await app.db.query(CALL).findOne({ where: { id: c2.id } })).coachStatus, null);
});

test('the Internal build has no call coach: every route is a 404', async () => {
  process.env.PLATFORM_MODE = 'internal';
  try {
    const r = await api('GET', '/crm-call-coach/status', as('A'));
    assert.equal(r.status, 404);
  } finally {
    process.env.PLATFORM_MODE = 'saas';
  }
});
