'use strict';

/**
 * G25 data enrichment + duplicate scan over HTTP: real Strapi on throwaway SQLite, mocked AI provider, stubbed website fetch.
 * Covers: GSTIN lookup, suggestions-only run, apply with edit + undo, SSRF-blocked website, org isolation, nightly dupe report.
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-enrich-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test',
  PLATFORM_MODE: 'saas',
  DATABASE_CLIENT: 'sqlite',
  DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(),
  ADMIN_JWT_SECRET: rand(),
  API_TOKEN_SALT: rand(),
  TRANSFER_TOKEN_SALT: rand(),
  ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','),
  CACHE_API_ENABLED: 'false',
  AI_ENABLED: 'true',
  AI_PROVIDER: 'mock',
  STRAPI_TELEMETRY_DISABLED: 'true',
  });
for (const k of ['RESEND_API_KEY', 'REDIS_URL', 'ANTHROPIC_API_KEY', 'AI_EMBEDDINGS_PROVIDER', 'AI_CREDIT_USD', 'AI_MIN_CREDITS_PER_CALL']) delete process.env[k];

let app;
let base;
const ids = {};
const realLog = console.log;
console.log = (...args) => (process.env.TEST_VERBOSE ? realLog(...args) : undefined);

async function api(method, url, { token, body, org } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* empty */
  }
  return { status: res.status, body: json };
}
const create = (uid, data) => app.entityService.create(uid, { data });
const as = (key) => ({ token: ids[`jwt${key}`], org: ids[`org${key[0]}`] });
const LEAD = 'api::lead-company.lead-company';


const { checksumChar } = require('../../src/utils/enrichment/gstin');
const GSTIN = (() => { const f = '27ABCDE1234F1Z'; return f + checksumChar(f); })();
const SITE = 'http://93.184.216.34/'; // public IP literal: passes the SSRF guard without DNS; the fetch is stubbed below
const HTML = `<html><head><title>Abcde Traders</title><meta name="description" content="Abcde Traders supplies steel fabrication parts."></head>
<body><a href="https://www.linkedin.com/company/abcde-traders">in</a><p>Steel fabrication shop with 120 employees.</p></body></html>`;

const realFetch = globalThis.fetch;
const outbound = [];
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.startsWith(base)) return realFetch(url, opts);
  if (u.includes('analytics.strapi.io')) throw new Error('telemetry off'); // Strapi's own telemetry, refused here
  outbound.push(u);
  if (u.startsWith('http://93.184.216.34')) return { status: 200, headers: new Headers({ 'content-type': 'text/html' }), body: null, text: async () => HTML };
  throw new Error(`test must not call external services: ${u}`);
};

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((resolve) => app.server.httpServer.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;

  const { createMockProvider } = require('@webfudge/ai');
  const { mockRespond } = require('../../src/utils/ai/mock-responder');
  require('../../src/utils/ai').setProvider(createMockProvider({ respond: mockRespond }));

  const { addMember } = require('../../src/utils/saas-org');
  const [crmApp] = await app.entityService.findMany('api::app.app', { filters: { slug: 'crm' }, limit: 1 });
  assert.ok(crmApp, 'SaaS catalog seeded the crm app');
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `enrich-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    await create('api::subscription.subscription', { organization: org.id, app: crmApp.id, status: 'active', planCode: 'standard', startDate: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 864e5), totalUsers: 5 });
    const u = await app.plugin('users-permissions').service('user').add({ username: `enr${key}${Date.now()}`, email: `enr-${key.toLowerCase()}@team.test`, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`user${key}`] = u.id;
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  ids.lead = (await create(LEAD, { companyName: 'Abcde', status: 'NEW', organization: ids.orgA, assignedTo: ids.userA, city: 'Pune', website: SITE })).id;
  ids.dupA = (await create(LEAD, { companyName: 'Sharma Traders Pvt Ltd', email: 'x@sharma.test', status: 'NEW', organization: ids.orgA })).id;
  ids.dupB = (await create(LEAD, { companyName: 'Sharma Traders', email: 'X@sharma.test', phone: '9876543210', status: 'NEW', organization: ids.orgA })).id;
  ids.otherOrg = (await create(LEAD, { companyName: 'Sharma Traders', email: 'x@sharma.test', status: 'NEW', organization: ids.orgB })).id;
});

after(async () => {
  globalThis.fetch = realFetch;
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-wal', '-shm', '-journal']) {
    try {
      fs.unlinkSync(DB_PATH + s);
    } catch {
      /* not created */
    }
  }
});

test('GSTIN lookup fills legal name, address and state; a bad GSTIN is a 400; anonymous is refused', async () => {
  const ok = await api('POST', '/crm-enrichment/gstin/lookup', { ...as('A'), body: { gstin: GSTIN.toLowerCase() } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.match(ok.body.data.fields.companyName, /Abcde Traders/);
  assert.equal(ok.body.data.fields.state, 'Maharashtra');
  assert.ok(ok.body.data.fields.address);
  assert.equal((await api('POST', '/crm-enrichment/gstin/lookup', { ...as('A'), body: { gstin: '27ABCDE1234F1Z0' === GSTIN ? '27ABCDE1234F1Z1' : '27ABCDE1234F1Z0' } })).status, 400);
  assert.equal((await api('POST', '/crm-enrichment/gstin/lookup', { body: { gstin: GSTIN } })).status, 401);
});

test('run proposes suggestions from GSTIN + website (+AI) + pasted LinkedIn and writes nothing to the record', async () => {
  const res = await api('POST', `/crm-enrichment/lead/${ids.lead}/run`, { ...as('A'), body: { gstin: GSTIN, linkedin: { url: 'https://www.linkedin.com/company/abcde-traders', size: '120' } } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const f = res.body.data.enrichment.fields;
  assert.match(f.companyName.value, /Abcde Traders Private Limited/);
  assert.equal(f.state.value, 'Maharashtra');
  assert.equal(f.state.status, 'pending');
  assert.equal(f.city.current, 'Pune', 'filled fields show the current value');
  assert.equal(f.linkedIn.value, 'https://www.linkedin.com/company/abcde-traders');
  assert.equal(f.employees.value, '51-200');
  assert.equal(f.industry.source, 'ai');
  assert.equal(f.industry.value, 'Metal fabrication');
  assert.deepEqual(outbound, [SITE], 'only the website was fetched (stubbed); LinkedIn and GSTIN never hit the network');
  const lead = await app.entityService.findOne(LEAD, ids.lead);
  assert.equal(lead.companyName, 'Abcde');
  assert.ok(!lead.state && !lead.gstin, 'suggestions only: nothing applied');
  const usage = await app.entityService.findMany('api::ai.ai-usage', { filters: { feature: 'grow.enrich_company' } });
  assert.ok(usage.length >= 1, 'AI step is metered');
});

test('accept with an edit applies, logs and is undoable; dismiss hides a field', async () => {
  const res = await api('POST', `/crm-enrichment/lead/${ids.lead}/apply`, { ...as('A'), body: { fields: { companyName: { value: 'Abcde Traders Pvt Ltd' }, state: {}, gstin: {}, city: {} } } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  let lead = await app.entityService.findOne(LEAD, ids.lead);
  assert.equal(lead.companyName, 'Abcde Traders Pvt Ltd');
  assert.equal(lead.state, 'Maharashtra');
  assert.equal(lead.gstin, GSTIN);
  assert.equal(lead.enrichment.fields.state.status, 'applied');
  const logs = await app.entityService.findMany('api::crm-activity.crm-activity', { filters: { leadCompany: ids.lead } });
  assert.ok(logs.some((l) => l.meta?.aiActionId === res.body.data.actionId), 'applied change is in the activity log');

  const d = await api('POST', `/crm-enrichment/lead/${ids.lead}/dismiss`, { ...as('A'), body: { field: 'industry' } });
  assert.equal(d.body.data.enrichment.fields.industry.status, 'dismissed');
  assert.equal((await api('POST', `/crm-enrichment/lead/${ids.lead}/dismiss`, { ...as('A'), body: { field: 'nope' } })).status, 400);

  const undo = await api('POST', `/ai/actions/${res.body.data.actionId}/undo`, as('A'));
  assert.equal(undo.status, 200, JSON.stringify(undo.body));
  lead = await app.entityService.findOne(LEAD, ids.lead);
  assert.equal(lead.companyName, 'Abcde');
  assert.ok(!lead.state && !lead.gstin, 'undo restored the record');
  assert.equal(lead.enrichment.fields.state.status, 'pending');
});

test('a website on a private or internal address is refused without any request; LinkedIn people links are refused', async () => {
  const before = outbound.length;
  for (const site of ['http://169.254.169.254/latest', 'http://metadata.internal/', 'http://10.0.0.7/']) {
    const res = await api('POST', `/crm-enrichment/lead/${ids.lead}/run`, { ...as('A'), body: { website: site } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(res.body.data.enrichment.warnings.some((w) => w.source === 'website' && /not allowed/.test(w.message)), site);
  }
  const li = await api('POST', `/crm-enrichment/lead/${ids.lead}/run`, { ...as('A'), body: { website: SITE, linkedin: { url: 'https://www.linkedin.com/in/someone' } } });
  assert.ok(li.body.data.enrichment.warnings.some((w) => w.source === 'linkedin'));
  assert.deepEqual(outbound.slice(before), [SITE], 'only the one safe website was fetched');
});

test('AI off: GSTIN + website still enrich without AI; other orgs get 404 and cannot apply', async () => {
  process.env.AI_ENABLED = 'false';
  try {
    const res = await api('POST', `/crm-enrichment/lead/${ids.lead}/run`, { ...as('A'), body: { gstin: GSTIN } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(res.body.data.enrichment.fields.state);
    assert.ok(!res.body.data.enrichment.fields.industry, 'no AI suggestion while AI is off');
  } finally {
    process.env.AI_ENABLED = 'true';
  }
  assert.equal((await api('GET', `/crm-enrichment/lead/${ids.lead}`, as('B'))).status, 404);
  assert.equal((await api('POST', `/crm-enrichment/lead/${ids.lead}/run`, { ...as('B'), body: {} })).status, 404);
  assert.equal((await api('POST', `/crm-enrichment/lead/${ids.lead}/apply`, { ...as('B'), body: { fields: { city: { value: 'X' } } } })).status, 404);
});

test('duplicate scan: report lists probable duplicates for this org only, dismiss removes a group, nightly runs per org', async () => {
  const run = await api('POST', '/crm-enrichment/duplicates/run', { ...as('A'), body: {} });
  assert.equal(run.status, 200, JSON.stringify(run.body));
  const g = run.body.data.groups.find((x) => x.records.some((r) => r.id === ids.dupA));
  assert.ok(g, 'Sharma Traders duplicates found');
  assert.deepEqual(g.records.map((r) => r.id).sort(), [ids.dupA, ids.dupB].sort(), 'other org record never appears');
  assert.equal(g.keepId, ids.dupB, 'fullest record is suggested as the one to keep');
  assert.match(g.mergeUrl, /merge\?keep=\d+&merge=\d+/);

  const rep = await api('GET', '/crm-enrichment/duplicates', as('A'));
  assert.equal(rep.body.data.groupCount, run.body.data.groupCount);
  assert.equal((await api('GET', '/crm-enrichment/duplicates', as('B'))).body.data, null, 'org B has no report yet');

  const { runNightly } = require('../../src/utils/enrichment/dedupe');
  const n = await runNightly(app);
  assert.equal(n.orgs, 2);
  const b = await api('GET', '/crm-enrichment/duplicates', as('B'));
  assert.equal(b.body.data.groupCount, 0);
  assert.equal(b.body.data.trigger, 'nightly');

  const dis = await api('POST', `/crm-enrichment/duplicates/${g.id}/dismiss`, { ...as('A'), body: {} });
  assert.equal(dis.status, 200);
  assert.ok(!(await api('GET', '/crm-enrichment/duplicates', as('A'))).body.data.groups.some((x) => x.id === g.id));
  const again = await api('POST', '/crm-enrichment/duplicates/run', { ...as('A'), body: {} });
  assert.ok(!again.body.data.groups.some((x) => x.id === g.id), 'a dismissed group stays dismissed on the next scan');
});
