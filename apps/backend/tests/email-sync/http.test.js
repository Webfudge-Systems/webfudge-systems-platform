'use strict';

/**
 * G9 email sync over HTTP: real Strapi on a throwaway SQLite database, MOCK mail providers.
 * Global fetch refuses every non-local URL, so a test run can never reach Google or Microsoft.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-email-sync-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false',
  CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', PUBLIC_URL: 'https://api.example.test', CRM_APP_URL: 'https://grow.example.test',
  EMAIL_TRACKING_SECRET: 'tracking-secret-for-tests', EMAIL_SEND_DAILY_CAP: '5',
});
for (const k of ['RESEND_API_KEY', 'REDIS_URL', 'MS_CLIENT_ID', 'MS_CLIENT_SECRET']) delete process.env[k];

const realFetch = globalThis.fetch;
globalThis.fetch = (url, opts) => {
  if (!/^http:\/\/127\.0\.0\.1[:/]/.test(String(url))) throw new Error(`blocked outbound request in test: ${url}`);
  return realFetch(url, opts);
};

let app; let base;
const ids = {};
const realLog = console.log;
console.log = (...a) => (process.env.TEST_VERBOSE ? realLog(...a) : undefined);

async function api(method, url, { token, body, org, raw } = {}) {
  const res = await realFetch(`${base}/api${url}`, {
    method, redirect: 'manual',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) return res;
  let json = null; try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const create = (uid, data) => app.entityService.create(uid, { data });
const as = (k) => ({ token: ids[`jwt${k}`], org: ids[`org${k}`] });
const LEAD = 'api::lead-company.lead-company';
const MSG = 'api::crm-email-message.crm-email-message';
const ACC = 'api::crm-email-account.crm-email-account';
const ACT = 'api::crm-activity.crm-activity';

/** Mock provider: records every call, nothing leaves the process. */
function mockAdapter() {
  const m = {
    provider: 'google', sent: [], inbox: [], failRefresh: false, refreshed: 0, code: null,
    authUrl: ({ state }) => `https://mock-provider.test/auth?state=${encodeURIComponent(state)}`,
    async exchangeCode({ code }) { m.code = code; return { accessToken: 'at-1', refreshToken: 'rt-1', expiresAt: new Date(Date.now() + 3600e3).toISOString(), email: 'rep@corp.test' }; },
    async refresh() {
      const { ProviderError } = require('../../src/utils/email-sync/providers');
      if (m.failRefresh) throw new ProviderError('invalid_grant', { status: 400, authError: true });
      m.refreshed += 1; return { accessToken: 'at-2', refreshToken: 'rt-1', expiresAt: new Date(Date.now() + 3600e3).toISOString() };
    },
    async listNew() { return { messages: m.inbox, cursor: String(Date.now()) }; },
    async send(args) { m.sent.push(args); return { providerMessageId: `sent-${m.sent.length}`, rfcMessageId: `<sent-${m.sent.length}@corp.test>`, threadId: `th-${m.sent.length}` }; },
  };
  return m;
}
let mock;

before(async () => { try {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  mock = mockAdapter();
  require('../../src/utils/email-sync/providers').setAdapter('google', mock);

  const { addMember } = require('../../src/utils/saas-org');
  const [crmApp] = await app.entityService.findMany('api::app.app', { filters: { slug: 'crm' }, limit: 1 });
  assert.ok(crmApp);
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `email-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    await create('api::subscription.subscription', { organization: org.id, app: crmApp.id, status: 'active', planCode: 'standard', startDate: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 864e5), totalUsers: 5 });
    const u = await app.plugin('users-permissions').service('user').add({ username: `em${key}${Date.now()}`, email: `rep-${key.toLowerCase()}@team.test`, firstName: `Rep${key}`, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`user${key}`] = u.id;
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  ids.lead = (await create(LEAD, { companyName: 'Sharma Traders', email: 'owner@sharma.test', status: 'NEW', organization: ids.orgA })).id;
  ids.contact = (await create('api::contact.contact', { firstName: '', lastName: 'Rao', email: 'rao@sharma.test', organization: ids.orgA, leadCompany: ids.lead })).id;
  ids.leadB = (await create(LEAD, { companyName: 'Other Co', email: 'x@other.test', status: 'NEW', organization: ids.orgB })).id;
} catch (e) { process.stderr.write(`BEFORE FAILED: ${e.stack}
`); throw e; } });

after(async () => {
  console.log = realLog;
  globalThis.fetch = realFetch;
  require('../../src/utils/email-sync/providers').setAdapter('google', null);
  if (app) await app.destroy();
  for (const s of ['', '-wal', '-shm', '-journal']) { try { fs.unlinkSync(DB_PATH + s); } catch { /* none */ } }
});

test('anonymous callers are refused on user routes; tracking and callback are public', async () => {
  for (const [m, p] of [['GET', '/crm-email/status'], ['POST', '/crm-email/send'], ['GET', '/crm-email/templates'], ['POST', '/crm-email/connect']]) {
    assert.equal((await api(m, p, { body: m === 'POST' ? {} : undefined })).status, 401, `${m} ${p}`);
  }
  const px = await api('GET', `/email-track/o/${'0'.repeat(32)}.gif`, { raw: true });
  assert.equal(px.status, 200);
  assert.equal(px.headers.get('content-type'), 'image/gif');
});

test('connect: OAuth URL carries signed state; callback stores ENCRYPTED tokens and never returns them', async () => {
  const st = await api('GET', '/crm-email/status', as('A'));
  assert.equal(st.body.data.providers.find((p) => p.provider === 'google').configured, true);
  assert.equal(st.body.data.providers.find((p) => p.provider === 'microsoft').configured, false);

  const c = await api('POST', '/crm-email/connect', { ...as('A'), body: { provider: 'google' } });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  const state = new URL(c.body.data.url).searchParams.get('state');
  assert.equal((await api('POST', '/crm-email/connect', { ...as('A'), body: { provider: 'microsoft' } })).status, 503);

  const bad = await api('GET', '/crm-email/oauth/callback/google?code=x&state=tampered', { raw: true });
  assert.equal(bad.status, 302);
  assert.match(bad.headers.get('location'), /email=expired/);

  const ok = await api('GET', `/crm-email/oauth/callback/google?code=the-code&state=${encodeURIComponent(state)}`, { raw: true });
  assert.match(ok.headers.get('location'), /^https:\/\/grow\.example\.test\/settings\/email\?email=connected/);
  assert.equal(mock.code, 'the-code');

  const row = await app.db.query(ACC).findOne({ where: { organization: ids.orgA } });
  assert.ok(row.credentialsEnc.startsWith('v1.') && !row.credentialsEnc.includes('at-1') && !row.credentialsEnc.includes('rt-1'));
  const after = await api('GET', '/crm-email/status', as('A'));
  assert.equal(after.body.data.accounts[0].email, 'rep@corp.test');
  assert.ok(!JSON.stringify(after.body).includes('credentialsEnc') && !JSON.stringify(after.body).includes('at-1'));
  assert.deepEqual((await api('GET', '/crm-email/status', as('B'))).body.data.accounts, [], 'org B sees no mailbox of org A');
});

test('a callback whose user is not a member of the org is refused', async () => {
  const { signState } = require('../../src/utils/email-sync/config');
  const state = signState({ o: ids.orgB, u: ids.userA, p: 'google' });
  const r = await api('GET', `/crm-email/oauth/callback/google?code=c&state=${encodeURIComponent(state)}`, { raw: true });
  assert.match(r.headers.get('location'), /email=not_member/);
  assert.equal(await app.db.query(ACC).count({ where: { organization: ids.orgB } }), 0);
});

test('sync: emails to or from a lead/contact land on their timeline; others are ignored; re-sync does not duplicate', async () => {
  const now = new Date().toISOString();
  mock.inbox = [
    { providerMessageId: 'g1', rfcMessageId: '<g1@sharma.test>', threadId: 't1', from: 'owner@sharma.test', to: ['rep@corp.test'], cc: [], subject: 'Re: quote', snippet: 'Please send the revised quote', sentAt: now },
    { providerMessageId: 'g2', rfcMessageId: '<g2@corp.test>', threadId: 't2', from: 'rep@corp.test', to: ['RAO@sharma.test'], cc: [], subject: 'Intro', snippet: 'Sent from Gmail directly', sentAt: now },
    { providerMessageId: 'g3', rfcMessageId: '<g3@x>', threadId: 't3', from: 'newsletter@random.test', to: ['rep@corp.test'], cc: [], subject: 'Sale!', snippet: 'spam', sentAt: now },
    { providerMessageId: 'g4', rfcMessageId: '<g4@other>', threadId: 't4', from: 'x@other.test', to: ['rep@corp.test'], cc: [], subject: 'Belongs to org B', snippet: 'b', sentAt: now },
  ];
  const r = await api('POST', '/crm-email/sync', { ...as('A'), body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.data, { stored: 2, skipped: 2 });

  const msgs = await api('GET', `/crm-email/messages?leadCompanyId=${ids.lead}`, as('A'));
  assert.equal(msgs.body.data.length, 2);
  assert.deepEqual(msgs.body.data.map((m) => m.direction).sort(), ['inbound', 'outbound']);
  assert.ok(!JSON.stringify(msgs.body).includes('trackingId') && !JSON.stringify(msgs.body).includes('bodyHtml'));

  const acts = await app.entityService.findMany(ACT, { filters: { organization: ids.orgA, action: 'email', leadCompany: ids.lead }, limit: 50 });
  assert.equal(acts.length, 2, 'the lead timeline shows both emails');
  const inbound = acts.find((a) => a.meta.direction === 'inbound');
  assert.equal(inbound.meta.inbound, true, 'inbound mail is what stops cadences (G14)');
  assert.match(inbound.summary, /Email received from owner@sharma\.test: Re: quote/);
  const viaTimeline = await api('GET', `/crm-activities/timeline?leadCompanyId=${ids.lead}`, as('A'));
  assert.ok(viaTimeline.body.data.some((a) => a.action === 'email'), 'the existing timeline endpoint returns email entries');

  const again = await api('POST', '/crm-email/sync', { ...as('A'), body: {} });
  assert.deepEqual(again.body.data, { stored: 0, skipped: 4 });
  assert.equal(await app.db.query(MSG).count({ where: { organization: ids.orgA } }), 2);
  assert.equal(await app.db.query(MSG).count({ where: { organization: ids.orgB } }), 0, 'nothing leaked into org B');
});

test('org isolation: org B cannot read org A emails, templates or send to org A records', async () => {
  assert.equal((await api('GET', `/crm-email/messages?leadCompanyId=${ids.lead}`, as('B'))).status, 404);
  await api('POST', '/crm-email/templates', { ...as('A'), body: { name: 'A only', subject: 's', body: 'b' } });
  assert.deepEqual((await api('GET', '/crm-email/templates', as('B'))).body.data, []);
});

test('templates: create, list, update, delete; merge preview with fallback and unresolved fields', async () => {
  const t = await api('POST', '/crm-email/templates', { ...as('A'), body: { name: 'Follow-up', subject: 'Quote for {{lead.companyName}}', body: 'Hi {{contact.firstName|there}},\nI am {{user.firstName}} from {{org.name}}.\nPhone {{lead.phone}}' } });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  ids.tpl = t.body.data.id;
  const p = await api('POST', '/crm-email/preview', { ...as('A'), body: { templateId: ids.tpl, leadCompanyId: ids.lead, contactId: ids.contact } });
  assert.equal(p.body.data.subject, 'Quote for Sharma Traders');
  assert.match(p.body.data.body, /^Hi there,\nI am RepA from Org A\./);
  assert.deepEqual(p.body.data.unresolved, ['lead.phone']);
  const up = await api('PUT', `/crm-email/templates/${ids.tpl}`, { ...as('A'), body: { name: 'Follow-up v2', body: 'Hi {{contact.firstName|there}}' } });
  assert.equal(up.body.data.name, 'Follow-up v2');
  assert.equal((await api('PUT', `/crm-email/templates/${ids.tpl}`, { ...as('B'), body: { name: 'hijack' } })).status, 404, 'org B cannot edit it');
  assert.equal((await api('POST', '/crm-email/preview', { ...as('B'), body: { templateId: ids.tpl, leadCompanyId: ids.lead } })).status, 404);
});

test('send: merges fields, tracks, goes through the provider adapter, logs the timeline; refuses unresolved fields', async () => {
  const blocked = await api('POST', '/crm-email/send', { ...as('A'), body: { to: ['rao@sharma.test'], leadCompanyId: ids.lead, contactId: ids.contact, subject: 'Hi {{lead.phone}}', body: 'x' } });
  assert.equal(blocked.status, 400);
  assert.equal(blocked.body.error.details.code, 'MERGE_UNRESOLVED');
  assert.equal(mock.sent.length, 0, 'nothing is sent when a merge field is empty');

  const r = await api('POST', '/crm-email/send', { ...as('A'), body: { to: ['Rao@Sharma.test'], leadCompanyId: ids.lead, contactId: ids.contact, templateId: ids.tpl, subject: 'Quote {{lead.companyName}}', body: 'Hi {{contact.firstName|there}}, see https://site.test/quote?id=7' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(mock.sent.length, 1);
  const s = mock.sent[0];
  assert.deepEqual(s.to, ['rao@sharma.test']);
  assert.equal(s.subject, 'Quote Sharma Traders');
  assert.equal(s.accessToken, 'at-1');
  assert.match(s.html, /\/api\/email-track\/o\/[0-9a-f]{32}\.gif/);
  assert.match(s.html, /\/api\/email-track\/c\/[0-9a-f]{32}\?u=/);
  assert.ok(!s.text.includes('email-track'), 'the plain-text part carries no tracking');

  const row = await app.db.query(MSG).findOne({ where: { providerMessageId: 'sent-1' } });
  assert.equal(row.source, 'crm');
  const act = await app.entityService.findMany(ACT, { filters: { organization: ids.orgA, action: 'email', subjectType: 'contact', subjectId: ids.contact }, limit: 10 });
  assert.ok(act.some((a) => a.meta.direction === 'outbound' && /Email sent to rao@sharma\.test/.test(a.summary)));

  // The same email is later seen by sync from the Sent folder: not stored twice.
  mock.inbox = [{ providerMessageId: 'different-id', rfcMessageId: '<sent-1@corp.test>', threadId: 'th-1', from: 'rep@corp.test', to: ['rao@sharma.test'], cc: [], subject: 'Quote Sharma Traders', snippet: 's', sentAt: new Date().toISOString() }];
  assert.deepEqual((await api('POST', '/crm-email/sync', { ...as('A'), body: {} })).body.data, { stored: 0, skipped: 1 });
  mock.inbox = [];
  ids.sentTracking = row.trackingId;
  ids.sentHtml = s.html;
});

test('send validation: recipients, record, foreign records, caps and not-connected', async () => {
  const send = (body, who = 'A') => api('POST', '/crm-email/send', { ...as(who), body });
  assert.equal((await send({ to: ['not-an-email'], leadCompanyId: ids.lead, subject: 's', body: 'b' })).body.error.details.code, 'NO_RECIPIENT');
  assert.equal((await send({ to: ['a@b.co'], subject: 's', body: 'b' })).body.error.details.code, 'NO_RECORD');
  assert.equal((await send({ to: ['a@b.co'], leadCompanyId: ids.lead, subject: '', body: 'b' })).body.error.details.code, 'NO_SUBJECT');
  assert.equal((await send({ to: ['a@b.co'], leadCompanyId: ids.leadB, subject: 's', body: 'b' })).status, 404, 'a lead of another org is not found');
  assert.equal((await send({ to: ['a@b.co'], leadCompanyId: ids.leadB, subject: 's', body: 'b' }, 'B')).body.error.details.code, 'EMAIL_NOT_CONNECTED', 'org B has no mailbox');
  const before = mock.sent.length;
  for (let i = 0; i < 6; i += 1) {
    const r = await send({ to: ['rao@sharma.test'], leadCompanyId: ids.lead, subject: `n${i}`, body: 'b', track: false });
    if (r.status === 429) { assert.equal(r.body.error.details.code, 'EMAIL_DAILY_CAP'); break; }
  }
  assert.equal(mock.sent.length - before, 4, 'the daily cap of 5 (one already sent) stops the 5th extra email');
});

test('tracking: open pixel and signed click redirect update counters and add one timeline line each', async () => {
  const id = ids.sentTracking;
  for (let i = 0; i < 3; i += 1) assert.equal((await api('GET', `/email-track/o/${id}.gif`, { raw: true })).status, 200);
  const link = ids.sentHtml.match(/href="[^"]*(\/api\/email-track\/c\/[^"]+)"/)[1].replace(/&amp;/g, '&');
  const click = await realFetch(`${base}${link.replace('/api', '/api')}`, { redirect: 'manual' });
  assert.equal(click.status, 302);
  assert.equal(click.headers.get('location'), 'https://site.test/quote?id=7');

  const row = await app.db.query(MSG).findOne({ where: { trackingId: id } });
  assert.equal(row.opens, 3);
  assert.equal(row.clicks, 1);
  assert.ok(row.firstOpenedAt);
  const lines = await app.entityService.findMany(ACT, { filters: { organization: ids.orgA, action: 'email', leadCompany: ids.lead }, limit: 100 });
  assert.equal(lines.filter((a) => a.meta.kind === 'email_open').length, 1, 'one "opened" line, not one per hit');
  assert.equal(lines.filter((a) => a.meta.kind === 'email_click').length, 1);

  const forged = await realFetch(`${base}${link.replace(/s=[^&]+/, 's=forged')}`, { redirect: 'manual' });
  assert.equal(forged.status, 400, 'a tampered link never redirects');
  const msgs = await api('GET', `/crm-email/messages?leadCompanyId=${ids.lead}`, as('A'));
  const shown = msgs.body.data.find((m) => m.subject === 'Quote Sharma Traders');
  assert.equal(shown.opens, 3);
});

test('an expired or revoked login marks the mailbox for reconnect and sends nothing', async () => {
  process.env.EMAIL_SEND_DAILY_CAP = '100';
  await app.db.query(ACC).update({ where: { organization: ids.orgA }, data: { tokenExpiresAt: new Date(Date.now() - 1000).toISOString() } });
  mock.failRefresh = true;
  const before = mock.sent.length;
  const r = await api('POST', '/crm-email/send', { ...as('A'), body: { to: ['rao@sharma.test'], leadCompanyId: ids.lead, subject: 's2', body: 'b', track: false } });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.details.code, 'EMAIL_RECONNECT');
  assert.equal(mock.sent.length, before);
  const st = await api('GET', '/crm-email/status', as('A'));
  assert.equal(st.body.data.accounts[0].status, 'reconnect');
  mock.failRefresh = false;
});

test('disconnect removes only my mailbox', async () => {
  const [acc] = (await api('GET', '/crm-email/status', as('A'))).body.data.accounts;
  assert.equal((await api('DELETE', `/crm-email/accounts/${acc.id}`, as('B'))).status, 404);
  assert.equal((await api('DELETE', `/crm-email/accounts/${acc.id}`, as('A'))).status, 200);
  assert.equal(await app.db.query(ACC).count({ where: { organization: ids.orgA } }), 0);
});
