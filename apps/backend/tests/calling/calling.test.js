'use strict';

/**
 * G17 built-in calling over HTTP: real Strapi on a throwaway SQLite database, MOCK telephony transport.
 * Global fetch refuses every non-local URL and the transport is the in-process mock, so a run can never reach Exotel or Knowlarity.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-calling-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL, CALLING_TRANSPORT: 'mock',
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', AI_PROVIDER: 'mock', AI_EMBEDDINGS_PROVIDER: 'hash',
  CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'), PUBLIC_URL: 'https://api.example.test',
});
for (const k of ['RESEND_API_KEY', 'REDIS_URL']) delete process.env[k];

const realFetch = globalThis.fetch;
globalThis.fetch = (url, opts) => {
  if (!/^http:\/\/127\.0\.0\.1[:/]/.test(String(url))) throw new Error(`blocked outbound request in test: ${url}`);
  return realFetch(url, opts);
};

let app; let base; let mock;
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
const CONTACT = 'api::contact.contact';
const CALL = 'api::crm-call.crm-call';
const ACT = 'api::crm-activity.crm-activity';
const CFG = 'api::crm-calling-config.crm-calling-config';
const EXOTEL_CREDS = { accountSid: 'acme', apiKey: 'key-secret-123456', apiToken: 'token-secret-123456' };

before(async () => { try {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  const { createMockTransport, setTransport } = require('../../src/utils/calling/transport');
  mock = createMockTransport();
  setTransport(mock);

  const { addMember } = require('../../src/utils/saas-org');
  const [crmApp] = await app.entityService.findMany('api::app.app', { filters: { slug: 'crm' }, limit: 1 });
  assert.ok(crmApp);
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `calling-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    await create('api::subscription.subscription', { organization: org.id, app: crmApp.id, status: 'active', planCode: 'standard', startDate: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 864e5), totalUsers: 5 });
    const u = await app.plugin('users-permissions').service('user').add({ username: `call${key}${Date.now()}`, email: `rep-${key.toLowerCase()}@team.test`, firstName: `Rep${key}`, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`user${key}`] = u.id;
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  ids.lead = (await create(LEAD, { companyName: 'Sharma Traders', phone: '98765 43210', status: 'NEW', organization: ids.orgA })).id;
  ids.contact = (await create(CONTACT, { firstName: 'Anil', lastName: 'Rao', phone: '+919811122233', organization: ids.orgA, leadCompany: ids.lead })).id;
  ids.noPhone = (await create(LEAD, { companyName: 'No Phone Ltd', status: 'NEW', organization: ids.orgA })).id;
  ids.dncLead = (await create(LEAD, { companyName: 'Quiet Co', phone: '9000000001', status: 'NEW', organization: ids.orgA, doNotCall: true })).id;
  ids.leadB = (await create(LEAD, { companyName: 'Other Co', phone: '9000000002', status: 'NEW', organization: ids.orgB })).id;
  ids.deal = (await create('api::deal.deal', { name: 'Sharma deal', organization: ids.orgA, leadCompany: ids.lead, contact: ids.contact })).id;
} catch (e) { process.stderr.write(`BEFORE FAILED: ${e.stack}\n`); throw e; } });

after(async () => {
  console.log = realLog;
  globalThis.fetch = realFetch;
  require('../../src/utils/calling/transport').setTransport(null);
  if (app) await app.destroy();
  for (const s of ['', '-wal', '-shm', '-journal']) { try { fs.unlinkSync(DB_PATH + s); } catch { /* none */ } }
});

test('anonymous callers are refused; the webhook answers 404 to a wrong secret', async () => {
  for (const [m, p] of [['GET', '/crm-calling/settings'], ['POST', '/crm-calling/call'], ['GET', '/crm-calling/calls'], ['GET', '/crm-calling/stats']]) {
    assert.equal((await api(m, p, { body: m === 'POST' ? {} : undefined })).status, 401, `${m} ${p}`);
  }
  const bad = 'a'.repeat(48);
  assert.equal((await api('POST', `/crm-calling/webhook/exotel/${bad}`, { form: { CallSid: 'x' } })).status, 404);
  assert.equal((await api('POST', '/crm-calling/webhook/exotel/short', { form: { CallSid: 'x' } })).status, 404);
});

test('calling cannot be turned on before credentials and a number are set; click-to-call says so', async () => {
  const a = as('A');
  const r = await api('PUT', '/crm-calling/settings', { ...a, body: { provider: 'exotel', enabled: true } });
  assert.equal(r.status, 400);
  assert.equal(r.body.error.details.code, 'INCOMPLETE_SETTINGS');
  const c = await api('POST', '/crm-calling/call', { ...a, body: { leadCompanyId: ids.lead } });
  assert.equal(c.status, 409);
  assert.equal(c.body.error.details.code, 'CALLING_NOT_CONFIGURED');
});

test('credentials are stored encrypted and only masked hints come back', async () => {
  const a = as('A');
  const r = await api('PUT', '/crm-calling/settings', { ...a, body: { provider: 'exotel', credentials: EXOTEL_CREDS, virtualNumber: '080 4711 2233', enabled: true } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const wire = JSON.stringify(r.body);
  assert.ok(!wire.includes('key-secret-123456') && !wire.includes('token-secret-123456'), 'secret leaked in the save response');
  assert.match(r.body.data.credentials.apiKey, /^••••/);
  assert.match(r.body.data.webhookUrl, /^https:\/\/api\.example\.test\/api\/crm-calling\/webhook\/exotel\/[a-f0-9]{48}$/);
  const get = await api('GET', '/crm-calling/settings', a);
  assert.ok(!JSON.stringify(get.body).includes('secret-123456'));
  assert.equal(get.body.data.enabled, true);
  const row = await app.db.query(CFG).findOne({ where: { organization: ids.orgA } });
  assert.match(row.credentialsEnc, /^v1\./);
  assert.ok(!row.credentialsEnc.includes('secret'));
  // Blank fields keep the stored secret on a later save.
  const again = await api('PUT', '/crm-calling/settings', { ...a, body: { provider: 'exotel', credentials: { accountSid: 'acme2' }, virtualNumber: '+918047112233' } });
  assert.equal(again.status, 200);
  assert.deepEqual(again.body.data.missingFields, []);
  assert.equal(JSON.parse(JSON.stringify(again.body.data)).virtualNumber, '+918047112233');
  ids.webhookUrl = again.body.data.webhookUrl.replace('https://api.example.test/api', '');
  assert.equal(ids.webhookUrl, r.body.data.webhookUrl.replace('https://api.example.test/api', ''), 'token is stable across saves');
  // Org B sees nothing of org A's setup.
  const b = await api('GET', '/crm-calling/settings', as('B'));
  assert.equal(b.body.data.enabled, false);
  assert.equal(b.body.data.config?.provider ?? null, null);
});

test('click-to-call needs the agent number, respects do-not-call and org boundaries', async () => {
  const a = as('A');
  assert.equal((await api('POST', '/crm-calling/call', { ...a, body: { leadCompanyId: ids.lead } })).body.error.details.code, 'AGENT_NUMBER_MISSING');
  assert.equal((await api('PUT', '/crm-calling/agents', { ...a, body: { phone: 'not a number' } })).status, 400);
  const saved = await api('PUT', '/crm-calling/agents', { ...a, body: { phone: '90000 11111' } });
  assert.equal(saved.body.data.phone, '+919000011111');

  assert.equal((await api('POST', '/crm-calling/call', { ...a, body: { leadCompanyId: ids.dncLead } })).body.error.details.code, 'DO_NOT_CALL');
  assert.equal((await api('POST', '/crm-calling/call', { ...a, body: { leadCompanyId: ids.noPhone } })).body.error.details.code, 'NO_PHONE');
  assert.equal((await api('POST', '/crm-calling/call', { ...a, body: { leadCompanyId: ids.leadB } })).status, 404, 'another org\'s lead');
  assert.equal((await api('POST', '/crm-calling/call', { ...a, body: {} })).status, 400);
  assert.equal(mock.requests.length, 0, 'nothing was dialled for refused calls');
});

test('click-to-call bridges the agent first, then the customer, and logs the call', async () => {
  const a = as('A');
  const r = await api('POST', '/crm-calling/call', { ...a, body: { contactId: ids.contact, dealId: ids.deal } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.data.status, 'initiated');
  assert.equal(r.body.data.direction, 'outbound');
  assert.equal(r.body.data.contact.id, ids.contact);
  assert.equal(r.body.data.deal.id, ids.deal);
  assert.equal(mock.requests.length, 1);
  const req = mock.requests[0];
  assert.match(req.url, /^https:\/\/api\.exotel\.com\/v1\/Accounts\/acme2\/Calls\/connect\.json$|Accounts\/acme\//);
  assert.equal(req.basicAuth.user, 'key-secret-123456');
  const sent = new URLSearchParams(req.body);
  assert.equal(sent.get('From'), '+919000011111', 'agent rings first');
  assert.equal(sent.get('To'), '+919811122233', 'contact number wins over the lead number');
  assert.equal(sent.get('CallerId'), '+918047112233');
  assert.equal(sent.get('Record'), 'true');
  assert.ok(sent.get('StatusCallback').includes('/api/crm-calling/webhook/exotel/'));
  ids.call = r.body.data.id;
  const row = await app.db.query(CALL).findOne({ where: { id: ids.call } });
  assert.match(row.providerCallId, /^mock-/);
  ids.sid = row.providerCallId;
  // Double click is blocked.
  assert.equal((await api('POST', '/crm-calling/call', { ...a, body: { contactId: ids.contact } })).body.error.details.code, 'CALL_IN_PROGRESS');
});

test('a provider failure marks the call failed and is reported', async () => {
  const a = as('A');
  mock.respond = () => ({ status: 401, body: { RestException: { Message: 'Authentication failed' } } });
  const r = await api('POST', '/crm-calling/call', { ...a, body: { leadCompanyId: ids.lead } });
  mock.respond = require('../../src/utils/calling/transport').createMockTransport().respond;
  assert.equal(r.status, 502);
  assert.equal(r.body.error.details.code, 'PROVIDER_AUTH');
  const failed = await app.db.query(CALL).findMany({ where: { organization: ids.orgA, status: 'failed' } });
  assert.equal(failed.length, 1);
  assert.match(failed[0].error, /Authentication failed/);
});

test('webhook: status updates, final callback with recording and duration; one timeline entry; replay is a no-op', async () => {
  const hook = (form) => api('POST', ids.webhookUrl, { form });
  const r1 = await hook({ CallSid: ids.sid, Status: 'in-progress', Direction: 'outbound-api', From: '+919000011111', To: '+919811122233' });
  assert.equal(r1.status, 200);
  assert.equal(await app.db.query(ACT).count({ where: { action: 'call' } }), 0, 'no timeline entry before the call ends');
  const final = { CallSid: ids.sid, Status: 'completed', Direction: 'outbound-api', From: '+919000011111', To: '+919811122233', ConversationDuration: '133', RecordingUrl: 'https://recordings.exotel.test/rec/abc.mp3' };
  assert.equal((await hook(final)).status, 200);
  const row = await app.db.query(CALL).findOne({ where: { id: ids.call } });
  assert.equal(row.status, 'completed');
  assert.equal(row.durationSec, 133);
  assert.equal(row.recordingUrl, 'https://recordings.exotel.test/rec/abc.mp3');
  assert.ok(row.answeredAt && row.endedAt);
  const acts = await app.db.query(ACT).findMany({ where: { action: 'call' } });
  assert.equal(acts.length, 2, 'one on the contact, one on the deal');
  assert.deepEqual(acts.map((x) => x.subjectType).sort(), ['contact', 'deal']);
  assert.match(acts[0].summary, /Outgoing call to Anil Rao · 2m 13s/);
  assert.equal(acts[0].meta.call.recordingUrl, 'https://recordings.exotel.test/rec/abc.mp3');
  // A late "in-progress" or a repeated final callback changes nothing.
  assert.equal((await hook({ ...final, Status: 'in-progress' })).body.status, 'duplicate');
  assert.equal((await hook(final)).body.status, 'duplicate');
  assert.equal(await app.db.query(ACT).count({ where: { action: 'call' } }), 2);
  // A recording that arrives later updates the timeline entry instead of adding one.
  const second = await app.db.query(CALL).create({ data: { organization: ids.orgA, provider: 'exotel', providerCallId: 'late-rec', direction: 'outbound', status: 'initiated', toNumber: '+919811122233', contact: ids.contact, leadCompany: ids.lead } });
  await hook({ CallSid: 'late-rec', Status: 'completed', Direction: 'outbound-api', From: '+919000011111', To: '+919811122233', Duration: '40' });
  await hook({ CallSid: 'late-rec', Status: 'completed', Direction: 'outbound-api', From: '+919000011111', To: '+919811122233', Duration: '40', RecordingUrl: 'https://recordings.exotel.test/rec/late.mp3' });
  const lateActs = (await app.db.query(ACT).findMany({ where: { action: 'call' } })).filter((x) => x.meta?.call?.id === second.id);
  assert.equal(lateActs.length, 1);
  assert.equal(lateActs[0].meta.call.recordingUrl, 'https://recordings.exotel.test/rec/late.mp3');
  // The timeline API shows it.
  const tl = await api('GET', `/crm-activities/timeline?contactId=${ids.contact}`, as('A'));
  assert.equal(tl.status, 200);
  assert.ok(JSON.stringify(tl.body).includes('Outgoing call to Anil Rao'));
});

test('a callback for another provider account is refused', async () => {
  const r = await api('POST', ids.webhookUrl, { form: { CallSid: 'zzz', Status: 'completed', AccountSid: 'somebody-else', From: '+919000011111', To: '+919811122233' } });
  assert.equal(r.status, 403);
});

test('outcome and notes update the call and its timeline entry; "do not call" sets the flag', async () => {
  const a = as('A');
  assert.equal((await api('PUT', `/crm-calling/calls/${ids.call}`, { ...a, body: { outcome: 'bogus' } })).status, 400);
  assert.equal((await api('PUT', `/crm-calling/calls/${ids.call}`, { ...as('B'), body: { outcome: 'interested' } })).status, 404, 'another org');
  const r = await api('PUT', `/crm-calling/calls/${ids.call}`, { ...a, body: { outcome: 'interested', notes: 'Wants a quote by Friday' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.outcome, 'interested');
  const acts = await app.db.query(ACT).findMany({ where: { action: 'call' } });
  assert.ok(acts.some((x) => /Interested/.test(x.summary) && x.meta.call.notes === 'Wants a quote by Friday'));
  await api('PUT', `/crm-calling/calls/${ids.call}`, { ...a, body: { outcome: 'do_not_call' } });
  assert.equal((await app.db.query(CONTACT).findOne({ where: { id: ids.contact } })).doNotCall, true);
  const blocked = await api('POST', '/crm-calling/call', { ...a, body: { contactId: ids.contact } });
  assert.equal(blocked.body.error.details.code, 'DO_NOT_CALL');
  assert.equal((await api('POST', '/crm-calling/dnc', { ...a, body: { contactId: ids.contact, value: false } })).body.data.doNotCall, false);
  assert.equal((await api('POST', '/crm-calling/dnc', { ...as('B'), body: { contactId: ids.contact, value: false } })).status, 404);
});

test('inbound: a missed call from a stranger becomes a lead once; a known number is matched', async () => {
  const hook = (form) => api('POST', ids.webhookUrl, { form });
  const miss = { CallSid: 'in-1', Status: 'no-answer', Direction: 'incoming', From: '+917777788888', To: '+918047112233' };
  const r = await hook(miss);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const call = await app.db.query(CALL).findOne({ where: { providerCallId: 'in-1' }, populate: { leadCompany: true } });
  assert.equal(call.status, 'missed');
  assert.ok(call.leadCompany, 'lead created');
  assert.equal(call.leadCompany.source, 'PHONE_CALL');
  assert.equal(call.leadCompany.phone, '+917777788888');
  await hook(miss);
  assert.equal((await app.db.query(LEAD).findMany({ where: { organization: ids.orgA, phone: '+917777788888' } })).length, 1, 'retry adds no second lead');
  assert.equal(await app.db.query(ACT).count({ where: { action: 'call', summary: { $startsWith: 'Missed call' } } }), 1);

  await hook({ CallSid: 'in-2', Status: 'completed', Direction: 'incoming', From: '9811122233', To: '+918047112233', DialWhomNumber: '+919000011111', ConversationDuration: '75', RecordingUrl: 'https://recordings.exotel.test/rec/in2.mp3' });
  const known = await app.db.query(CALL).findOne({ where: { providerCallId: 'in-2' }, populate: { contact: true, leadCompany: true, agent: true } });
  assert.equal(known.direction, 'inbound');
  assert.equal(known.status, 'completed');
  assert.equal(known.contact?.id, ids.contact);
  assert.equal(known.leadCompany?.id, ids.lead);
  assert.equal(known.agent?.id, ids.userA, 'agent found by the number that rang');
});

test('call list, filters and stats are org-scoped', async () => {
  const a = as('A');
  const all = await api('GET', '/crm-calling/calls', a);
  assert.equal(all.status, 200);
  assert.ok(all.body.meta.total >= 4);
  assert.ok(all.body.data.every((c) => c.fromNumber !== undefined && !('providerCallId' in c)));
  const byContact = await api('GET', `/crm-calling/calls?contactId=${ids.contact}`, a);
  assert.ok(byContact.body.data.length >= 2 && byContact.body.data.every((c) => c.contact.id === ids.contact));
  assert.ok((await api('GET', '/crm-calling/calls?direction=inbound&status=missed', a)).body.data.every((c) => c.status === 'missed'));
  const st = (await api('GET', '/crm-calling/stats?days=30', a)).body.data;
  assert.ok(st.total >= 4 && st.inbound >= 2 && st.missed >= 1 && st.connected >= 2);
  assert.ok(st.talkSec >= 133 + 75 && st.avgDurationSec > 0);
  assert.equal(st.byOutcome.do_not_call, 1);
  assert.equal(st.agents[0].agentId, ids.userA);
  const b = (await api('GET', '/crm-calling/calls', as('B'))).body;
  assert.equal(b.meta.total, 0);
  assert.equal((await api('GET', '/crm-calling/stats', as('B'))).body.data.total, 0);
  assert.equal((await api('GET', `/crm-calling/calls/${ids.call}`, as('B'))).status, 404);
});

test('Knowlarity adapter: makecall request shape and callback parsing (mock transport)', async () => {
  const { getAdapter } = require('../../src/utils/calling/providers');
  const k = getAdapter('knowlarity');
  const t = require('../../src/utils/calling/transport').createMockTransport();
  require('../../src/utils/calling/transport').setTransport(t);
  try {
    const out = await k.connect({ creds: { srNumber: '+918047000000', apiKey: 'k', authKey: 'a' }, agent: '+919000011111', customer: '+919811122233', callerId: '+918047000000' });
    assert.match(out.providerCallId, /^mock-/);
    const sent = JSON.parse(t.requests[0].body);
    assert.deepEqual([sent.agent_number, sent.customer_number, sent.k_number], ['+919000011111', '+919811122233', '+918047000000']);
    assert.equal(t.requests[0].headers['x-api-key'], 'k');
  } finally { require('../../src/utils/calling/transport').setTransport(mock); }
  const ev = k.parseWebhook({ body: { uuid: 'u1', business_call_type: 'Incoming', customer_number: '+919811122233', agent_number: '+919000011111', call_duration: '12', resource_url: 'https://rec.test/a.mp3', call_status: 'answered' } });
  assert.deepEqual([ev.providerCallId, ev.direction, ev.status, ev.durationSec, ev.recordingUrl], ['u1', 'inbound', 'completed', 12, 'https://rec.test/a.mp3']);
  assert.equal(k.parseWebhook({ body: { uuid: 'u2', business_call_type: 'Missed', customer_number: '9811122233' } }).status, 'no_answer');
  assert.equal(k.parseWebhook({ body: { uuid: 'u3', call_recording: 'javascript:alert(1)' } }).recordingUrl, null, 'only http(s) recordings are kept');
});
