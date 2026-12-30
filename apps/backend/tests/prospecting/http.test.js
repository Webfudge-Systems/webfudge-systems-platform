'use strict';

/**
 * Find leads over HTTP: real Strapi on throwaway SQLite, the data supplier (Treg) stubbed at fetch.
 * Covers: access, credits (use, return, limits, races), spending limit, adding to the CRM, outreach blocks,
 * removal, organization isolation and cleanup.
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-prospecting-${process.pid}-${Date.now()}.db`;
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
  TREG_TOKEN: 'test-token',
  STRAPI_TELEMETRY_DISABLED: 'true',
  });
for (const k of ['RESEND_API_KEY', 'REDIS_URL', 'ANTHROPIC_API_KEY', 'AI_EMBEDDINGS_PROVIDER', 'PROSPECTING_TOTAL_LIMIT_USD', 'PROSPECTING_ENABLED', 'PROSPECTING_PROVIDER', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']) delete process.env[k];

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


const PROSPECT = 'api::crm-prospecting.prospect';
const METER = 'api::crm-prospecting.lead-credit-meter';
const ENTRY = 'api::crm-prospecting.lead-credit-entry';
const db = (uid) => app.db.query(uid);

// ---------- the stubbed supplier: each test sets what an endpoint answers ----------
const company = (name, domain, over = {}) => ({ company_data: { company_name: name, company_domain: domain, company_primary_address: { city: 'Pune', state: 'Maharashtra', country_code: 'IN' }, ...over } });
const person = (domain, over = {}) => ({ name: 'Asha Rao', title: 'Founder', company_domain: domain, profile_url: 'https://www.linkedin.com/in/asha', ...over });
const calls = [];
const treg = {};
const reset = () => {
  calls.length = 0;
  Object.assign(treg, {
    'treg.companies.search': () => ({ cost: 3000, output: { companies: [] } }),
    'treg.google.serp.maps': () => ({ cost: 1500, output: { places: [] } }),
    'treg.people.search': (b) => ({ cost: 2000, output: { people: [person(b.company_domain)] } }),
    'treg.people.email.find': (b) => ({ cost: 5000, output: { email: `asha@${b.domain}` }, treg: { domain_match: true, verification: { verdict: 'valid' } } }),
  });
};
reset();
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.startsWith(base)) return realFetch(url, opts);
  if (!u.startsWith('https://treg.to/call/')) throw new Error(`test must not call external services: ${u}`);
  const id = u.split('/').pop();
  const body = JSON.parse(opts.body);
  calls.push({ id, body, headers: opts.headers });
  const r = await treg[id](body);
  return new Response(JSON.stringify(r.raw || { output: r.output, _treg: r.treg || {} }), { status: r.status || 200, headers: { 'x-treg-cost-micro': String(r.cost ?? 0) } });
};

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((resolve) => app.server.httpServer.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;

  const { addMember } = require('../../src/utils/saas-org');
  const [crmApp] = await app.entityService.findMany('api::app.app', { filters: { slug: 'crm' }, limit: 1 });
  assert.ok(crmApp, 'SaaS catalog seeded the crm app');
  for (const key of ['A', 'B', 'C', 'D']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `prospect-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    await create('api::subscription.subscription', { organization: org.id, app: crmApp.id, status: 'active', planCode: key === 'C' ? 'free' : 'standard', startDate: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 864e5), totalUsers: 5 });
    const u = await app.plugin('users-permissions').service('user').add({ username: `pros${key}${Date.now()}`, email: `pros-${key.toLowerCase()}@team.test`, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`user${key}`] = u.id;
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  // C is on the Free plan; the others are on Pro.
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

const search = (key, body) => api('POST', '/crm-prospecting/search', { ...as(key), body: { mode: 'companies', what: 'interior design', state: 'Maharashtra', ...body } });
const contact = (key, id) => api('POST', `/crm-prospecting/prospects/${id}/contact`, as(key));
const add = (key, list) => api('POST', '/crm-prospecting/prospects/add', { ...as(key), body: { ids: list } });
const credits = async (key) => (await api('GET', '/crm-prospecting/status', as(key))).body.data.credits;
/** Search that returns these [name, domain] companies; gives back the saved prospects by name. */
async function found(key, list) {
  treg['treg.companies.search'] = () => ({ cost: 1000, output: { companies: list.map(([n, d, o]) => company(n, d, o)) } });
  const r = await search(key);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return Object.fromEntries(r.body.data.prospects.map((p) => [p.name, p]));
}
const totalCost = async () => (await db(METER).findOne({ where: { key: 'platform:total' } })).costMicro;

test('access: the token switches it on for every organization, and the plan decides who can use it', async () => {
  reset();
  assert.equal((await api('GET', '/crm-prospecting/status')).status, 401);
  assert.equal((await api('GET', '/crm-prospecting/prospects', { token: ids.jwtA, org: ids.orgB })).status, 403);
  for (const key of ['A', 'D']) assert.equal((await api('GET', '/crm-prospecting/status', as(key))).body.data.enabled, true, key);
  assert.equal((await search('C')).status, 402);
  assert.equal((await api('GET', '/crm-prospecting/status', as('C'))).body.data.credits, null);
  const listed = async (key) => 'crm.prospecting' in (await api('GET', '/saas/access', as(key))).body.features;
  assert.deepEqual([await listed('A'), await listed('C'), await listed('D')], [true, true, true], 'the menu item shows on every plan');

  const isOff = async (why) => {
    assert.deepEqual((await api('GET', '/crm-prospecting/status', as('A'))).body.data, { enabled: false }, why);
    assert.equal((await search('A')).status, 404, why);
    assert.equal(await listed('A'), false, why);
  };
  process.env.PROSPECTING_ENABLED = 'false';
  await isOff('switched off');
  delete process.env.PROSPECTING_ENABLED;
  const env = { NODE_ENV: process.env.NODE_ENV, TREG_TOKEN: process.env.TREG_TOKEN };
  try {
    Object.assign(process.env, { NODE_ENV: 'production', TREG_TOKEN: '', PROSPECTING_PROVIDER: 'mock' });
    await isOff('production without a token never shows invented data');
  } finally {
    process.env.TREG_TOKEN = env.TREG_TOKEN;
    if (env.NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = env.NODE_ENV;
    delete process.env.PROSPECTING_PROVIDER;
  }
  assert.equal(calls.length, 0);
});

test('search: bad input is refused before any cost; results are cleaned, saved once, and paged', async () => {
  reset();
  for (const b of [{ what: 'x' }, { state: 'Texas' }, { what: '' }]) assert.equal((await search('A', b)).status, 400);
  assert.equal(calls.length, 0);
  treg['treg.companies.search'] = (b) => ({ cost: 2000, output: { companies: b.cursor ? [company('Third', 'third.in')] : [company('First', 'first.in'), company('First', 'first.in'), company('Far', 'far.com', { company_primary_address: { country_code: 'US' } })], next_cursor: b.cursor ? null : 'c2' } });
  const one = await search('A', { size: '11-50', city: 'Pune' });
  assert.equal(one.status, 200, JSON.stringify(one.body));
  assert.deepEqual(one.body.data.prospects.map((p) => p.name), ['First']);
  assert.equal(one.body.data.hasMore, true);
  const h = calls[0].headers;
  assert.deepEqual([calls[0].body.employees_min, calls[0].body.employees_max, calls[0].body.city], [11, 50, 'Pune']);
  assert.equal(h['X-Treg-Meta'], `customer=org_${ids.orgA}, feature=find-leads`);
  assert.ok(Number(h['X-Treg-Route-Max-Cost']) <= 0.03 && h['Idempotency-Key']);
  const two = await api('POST', '/crm-prospecting/search', { ...as('A'), body: { searchId: one.body.data.searchId } });
  assert.deepEqual(two.body.data.prospects.map((p) => p.name), ['Third']);
  assert.equal(two.body.data.hasMore, false);
  assert.equal((await api('POST', '/crm-prospecting/search', { ...as('B'), body: { searchId: one.body.data.searchId } })).status, 400, 'another org cannot continue it');
  await search('A');
  assert.equal(await db(PROSPECT).count({ where: { organization: ids.orgA, domain: 'first.in' } }), 1);
  assert.equal((await credits('A')).searches, 3);
  assert.equal(await totalCost(), 6000);
});

test('contact: a hit uses one credit, a miss or an unconfirmed email returns it, a second click is refused', async () => {
  reset();
  const p = await found('A', [['Hit', 'hit.in'], ['Nobody', 'nobody.in'], ['Unsure', 'unsure.in'], ['Social', 'facebook.com/social']]);
  const before = await credits('A');
  const cost = await totalCost();
  const hit = await contact('A', p.Hit.id);
  assert.equal(hit.status, 200, JSON.stringify(hit.body));
  assert.deepEqual([hit.body.data.prospect.status, hit.body.data.prospect.email, hit.body.data.prospect.personName], ['contact_found', 'asha@hit.in', 'Asha Rao']);
  assert.equal(hit.body.data.credits.used, before.used + 1);
  assert.equal(await totalCost(), cost + 7000, 'only the real cost stays');
  assert.equal((await contact('A', p.Hit.id)).status, 409);

  treg['treg.people.search'] = () => ({ cost: 2000, output: { people: [person('stranger.com')] } });
  const miss = await contact('A', p.Nobody.id);
  assert.equal(miss.body.data.prospect.status, 'no_contact');
  assert.equal(miss.body.data.prospect.personName, null);

  reset();
  treg['treg.people.email.find'] = () => ({ cost: 1000, output: { email: 'asha@unsure.in' }, treg: { verification: { verdict: 'catch_all' } } });
  const unsure = await contact('A', p.Unsure.id);
  assert.deepEqual([unsure.body.data.prospect.status, unsure.body.data.prospect.email, unsure.body.data.prospect.personName], ['person_found', null, 'Asha Rao']);
  const now = await credits('A');
  assert.equal(now.used, before.used + 1);
  assert.equal(now.lookups, before.lookups + 3);
  assert.equal(p.Social.canFindContact, false);
  assert.equal((await contact('A', p.Social.id)).status, 400);
});

test('contact: a supplier failure returns the credit and the company can be tried again', async () => {
  reset();
  const p = await found('A', [['Flaky', 'flaky.in']]);
  const before = await credits('A');
  const cost = await totalCost();
  treg['treg.people.email.find'] = () => ({ status: 500, cost: 0, output: null });
  assert.equal((await contact('A', p.Flaky.id)).status, 502);
  const now = await credits('A');
  assert.deepEqual([now.used, now.lookups], [before.used, before.lookups]);
  assert.equal(await totalCost(), cost + 2000, 'the first step was paid');
  treg['treg.people.search'] = () => { throw new Error('dropped'); };
  assert.equal((await contact('A', p.Flaky.id)).status, 502);
  assert.equal(await totalCost(), cost + 2000 + 20000, 'a lost answer may have been charged, so the ceiling is counted');
  reset();
  assert.equal((await contact('A', p.Flaky.id)).status, 200);
  assert.equal(await db(ENTRY).count({ where: { status: 'pending' } }), 0);
});

test('two clicks at once make one lookup; the last credit cannot be used twice', async () => {
  reset();
  const p = await found('B', [['One', 'one.in'], ['Two', 'two.in'], ['Three', 'three.in']]);
  const same = await Promise.all([contact('B', p.One.id), contact('B', p.One.id)]);
  assert.deepEqual(same.map((r) => r.status).sort(), [200, 409]);
  const meter = await db(METER).findOne({ where: { organization: ids.orgB } });
  await db(METER).update({ where: { id: meter.id }, data: { used: 49 } });
  const last = await Promise.all([contact('B', p.Two.id), contact('B', p.Three.id)]);
  assert.deepEqual(last.map((r) => r.status).sort(), [200, 402]);
  assert.equal(last.find((r) => r.status === 402).body.error.details.code, 'LEAD_CREDITS_EXHAUSTED');
  assert.equal((await credits('B')).remaining, 0);
  await db(METER).update({ where: { id: meter.id }, data: { used: 0, lookups: 150 } });
  const refused = p[last[0].status === 402 ? 'Two' : 'Three'];
  assert.equal((await contact('B', refused.id)).body.error.details.code, 'LOOKUP_LIMIT');
  await db(METER).update({ where: { id: meter.id }, data: { lookups: 0, searches: 100 } });
  assert.equal((await search('B')).status, 429);
  await db(METER).update({ where: { id: meter.id }, data: { searches: 0 } });
});

test('the platform spending limit stops calls and takes no credit', async () => {
  reset();
  const p = await found('A', [['Limit', 'limit.in']]);
  const before = await credits('A');
  const n = calls.length;
  for (const v of ['0.05', 'ten']) {
    process.env.PROSPECTING_TOTAL_LIMIT_USD = v;
    assert.equal((await contact('A', p.Limit.id)).status, 503);
    assert.equal((await search('A')).status, 503);
  }
  delete process.env.PROSPECTING_TOTAL_LIMIT_USD;
  assert.equal(calls.length, n);
  assert.deepEqual(await credits('A'), before);
  assert.equal((await contact('A', p.Limit.id)).status, 200);
});

test('add: creates one lead without deadline, consent or SDR; known companies open the existing lead', async () => {
  reset();
  const S = require('../../src/utils/crm-org-settings');
  await db(S.SETTING_UID).create({ data: { key: 'lead_sla', value: { enabled: true, firstContactMinutes: 30 }, organization: ids.orgA } });
  const known = await create(LEAD, { companyName: 'Known', website: 'https://www.known.in/home', status: 'NEW', source: 'WEBSITE', organization: ids.orgA });
  await create(LEAD, { companyName: 'Fresh elsewhere', website: 'https://fresh.in', status: 'NEW', organization: ids.orgB });
  const p = await found('A', [['Fresh', 'fresh.in'], ['Known Co', 'known.in'], ['Bare', 'bare.in']]);
  assert.equal(p['Known Co'].leadCompanyId, known.id);
  assert.equal(p.Fresh.leadCompanyId, null, 'a lead of another org is not shown');
  await contact('A', p.Fresh.id);
  await contact('A', p['Known Co'].id);
  const r = await add('A', [p.Fresh.id, p['Known Co'].id, p.Bare.id]);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.data.results.map((x) => x.status), ['created', 'merged', 'skipped']);
  assert.equal(r.body.data.results[1].leadCompanyId, known.id);
  const lead = await app.entityService.findOne(LEAD, r.body.data.results[0].leadCompanyId, { populate: ['assignedTo'] });
  assert.deepEqual([lead.source, lead.email, lead.website, lead.assignedTo.id], ['PROSPECTING', 'asha@fresh.in', 'fresh.in', ids.userA]);
  assert.equal(lead.firstContactDueAt, null);
  const web = await require('../../src/utils/lead-ingest').ingestLead(app, { orgId: ids.orgA, source: 'WEBSITE', lead: { fullName: 'Web Person', email: 'w@web.test' } });
  assert.ok((await app.entityService.findOne(LEAD, web.leadCompanyId)).firstContactDueAt, 'other sources keep the deadline');
  assert.equal((await add('A', [p.Fresh.id])).body.data.results[0].status, 'already_added');
  assert.equal(await app.entityService.count(LEAD, { filters: { organization: ids.orgA, website: { $contains: 'fresh.in' } } }), 1);
  assert.equal((await add('A', [])).status, 400);
});

test('local businesses: phone only, no lookup needed, and no invented contact person', async () => {
  reset();
  treg['treg.google.serp.maps'] = () => ({ cost: 1500, output: { places: [{ name: 'Move It', phone: '098765 43210', city: 'Pune', place_id: 'pl1' }] } });
  const r = await search('A', { mode: 'places', what: 'movers', city: 'Pune' });
  const [p] = r.body.data.prospects;
  assert.deepEqual([p.phone, p.canAdd, p.canFindContact], ['+919876543210', true, false]);
  const [out] = (await add('A', [p.id])).body.data.results;
  assert.equal(out.status, 'created');
  assert.equal(await app.entityService.count('api::contact.contact', { filters: { leadCompany: { id: out.leadCompanyId } } }), 0);
});

test('another organization cannot read, look up, add or remove', async () => {
  reset();
  const p = await found('A', [['Mine', 'mine.in']]);
  const n = calls.length;
  assert.equal((await contact('B', p.Mine.id)).status, 404);
  assert.deepEqual((await add('B', [p.Mine.id])).body.data.results, []);
  for (const a of ['dismiss', 'remove-person']) assert.equal((await api('POST', `/crm-prospecting/prospects/${p.Mine.id}/${a}`, as('B'))).status, 404);
  const list = (await api('GET', '/crm-prospecting/prospects', as('B'))).body.data.prospects;
  assert.ok(!list.some((x) => x.name === 'Mine'));
  assert.equal(calls.length, n);
});

test('opt-out clears the person everywhere and blocks a later find; only hashes are stored', async () => {
  reset();
  const a = await found('A', [['Leave', 'leave.in']]);
  const b = await found('B', [['Leave', 'leave.in']]);
  await contact('A', a.Leave.id);
  await contact('B', b.Leave.id);
  const r = await api('POST', `/crm-prospecting/prospects/${a.Leave.id}/remove-person`, { ...as('A'), body: { reason: 'opt_out' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  for (const id of [a.Leave.id, b.Leave.id]) {
    const row = await db(PROSPECT).findOne({ where: { id } });
    assert.deepEqual([row.personName, row.email, row.status], [null, null, 'no_contact']);
  }
  const stored = await db('api::crm-prospecting.prospect-suppression').findMany({});
  assert.ok(stored.length && stored.every((s) => /^[0-9a-f]{64}$/.test(s.hash)));
  await db(PROSPECT).update({ where: { id: b.Leave.id }, data: { status: 'found' } });
  const again = await contact('B', b.Leave.id);
  assert.deepEqual([again.body.data.prospect.status, again.body.data.prospect.personName], ['no_contact', null]);
});

test('a dismissed company stays hidden; cleanup deletes old rows, keeps added ones and closes stale lookups', async () => {
  reset();
  const p = await found('A', [['Gone', 'gone.in'], ['Old', 'old.in']]);
  await api('POST', `/crm-prospecting/prospects/${p.Gone.id}/dismiss`, as('A'));
  assert.deepEqual(Object.keys(await found('A', [['Gone', 'gone.in'], ['Old', 'old.in']])), ['Old']);
  const added = await db(PROSPECT).findOne({ where: { status: 'added', domain: 'fresh.in' } });
  const old = new Date(Date.now() - 91 * 864e5);
  for (const id of [p.Old.id, added.id]) await db(PROSPECT).update({ where: { id }, data: { lastFoundAt: old } });
  const credit = require('../../src/utils/prospecting/credits');
  const before = await credits('A');
  const entry = await credit.reserve(ids.orgA, { kind: 'contact', userId: ids.userA, maxMicro: 50000 });
  assert.equal((await credits('A')).used, before.used + 1);
  assert.equal(await credit.sweepStale(new Date(Date.now() + 1000)), 1);
  assert.equal((await credits('A')).used, before.used);
  assert.equal(await credit.settle(entry, { costMicro: 0 }), false, 'closed only once');
  const out = await require('../../src/utils/prospecting').cleanup();
  assert.equal(out.deleted, 1);
  assert.equal(await db(PROSPECT).findOne({ where: { id: p.Old.id } }), null);
  const kept = await db(PROSPECT).findOne({ where: { id: added.id } });
  assert.deepEqual([kept.leadCompanyId > 0, kept.personName, kept.email], [true, null, null]);
});

const RZ = { RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 'mock_secret', RAZORPAY_WEBHOOK_SECRET: 'mock_whsec' };
const hmac = (secret, s) => crypto.createHmac('sha256', secret).update(s).digest('hex');
const buy = (key, pack = 'leads_50', extra = {}) => api('POST', '/crm-prospecting/credits/checkout', { ...as(key), body: { pack, ...extra } });
const verify = (key, orderId, pay, signature = hmac('mock_secret', `${orderId}|${pay}`)) =>
  api('POST', '/billing/verify', { ...as(key), body: { razorpay_order_id: orderId, razorpay_payment_id: pay, razorpay_signature: signature } });
const hook = (event, orderId, pay) => {
  const raw = JSON.stringify({ event, payload: { payment: { entity: { id: pay, order_id: orderId, error_description: 'Declined' } } } });
  return fetch(`${base}/api/billing/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': hmac('mock_whsec', raw) }, body: raw });
};
const payment = (orderId) => db('api::billing-payment.billing-payment').findOne({ where: { razorpayOrderId: orderId } });

test('buying credits: who can buy, server-side prices, and each payment counts once', async () => {
  reset();
  const packs = async (key) => (await api('GET', '/crm-prospecting/status', as(key))).body.data.packs;
  assert.deepEqual(await packs('D'), [], 'nothing on sale until Razorpay is set up');
  assert.equal((await buy('D')).status, 409);

  Object.assign(process.env, RZ);
  const rz = require('../../src/utils/razorpay');
  const orders = [];
  rz.createOrder = async (o) => { orders.push(o); return { id: `order_${orders.length}` }; };
  assert.deepEqual((await packs('D')).map((p) => [p.id, p.credits, p.price, p.tax, p.total]), [['leads_50', 50, 499, 89.82, 588.82], ['leads_200', 200, 1499, 269.82, 1768.82]]);

  const { addMember } = require('../../src/utils/saas-org');
  await addMember(app, { orgId: ids.orgD, userId: ids.userC, role: 'Member' });
  const member = { token: ids.jwtC, org: ids.orgD };
  assert.deepEqual((await api('GET', '/crm-prospecting/status', member)).body.data?.packs ?? [], []);
  assert.equal((await api('POST', '/crm-prospecting/credits/checkout', { ...member, body: { pack: 'leads_50' } })).status, 403);
  assert.equal((await buy('C')).status, 402, 'Free plan');
  const sub = await db('api::subscription.subscription').findOne({ where: { organization: ids.orgD } });
  const access = require('../../src/utils/saas-access');
  await db('api::subscription.subscription').update({ where: { id: sub.id }, data: { status: 'trial', planCode: 'trial', trialEndsAt: new Date(Date.now() + 864e5) } });
  access.invalidateOrgAccess(ids.orgD);
  assert.deepEqual(await packs('D'), [], 'trial');
  await db('api::subscription.subscription').update({ where: { id: sub.id }, data: { status: 'active', planCode: 'standard' } });
  access.invalidateOrgAccess(ids.orgD);
  process.env.PROSPECTING_TOTAL_LIMIT_USD = '1.5';
  assert.deepEqual((await packs('D')).map((p) => p.id), ['leads_50'], 'no pack we may not be able to deliver');
  delete process.env.PROSPECTING_TOTAL_LIMIT_USD;
  assert.equal((await buy('D', 'leads_9999')).status, 409);
  assert.equal(orders.length, 0);

  const o = await buy('D', 'leads_50', { price: 1, credits: 9999, amount: 100 });
  assert.equal(o.status, 200, JSON.stringify(o.body));
  assert.equal(orders[0].amount, 58882, 'the price comes from the server');
  const { orderId } = o.body.data;
  assert.equal((await verify('D', orderId, 'pay_1', 'nope')).status, 400);
  assert.equal((await credits('D')).bought, 0);

  const all = await Promise.all([verify('D', orderId, 'pay_1'), hook('order.paid', orderId, 'pay_1'), hook('payment.captured', orderId, 'pay_1'), verify('D', orderId, 'pay_1')]);
  assert.deepEqual(all.map((r) => r.status), [200, 200, 200, 200]);
  assert.equal((await credits('D')).bought, 50, 'once, however many confirmations arrive');
  await hook('payment.failed', orderId, 'pay_0');
  await hook('order.paid', orderId, 'pay_1');
  assert.equal((await credits('D')).bought, 50, 'a late failure does not reopen it');
  const row = await payment(orderId);
  assert.equal(row.status, 'paid');
  assert.match(row.invoiceNumber, /^WF-\d{4}-\d{6}$/);
  const invoice = (await api('GET', `/billing/invoices/${row.id}`, as('D'))).body.invoice;
  assert.deepEqual([invoice.kind, invoice.description, invoice.amountTotal], ['lead_credits', '50 lead credits', 588.82]);
  assert.equal((await db('api::subscription.subscription').findOne({ where: { id: sub.id } })).planCode, 'standard', 'the plan is untouched');

  const retry = (await buy('D')).body.data.orderId;
  await hook('payment.failed', retry, 'pay_2');
  assert.deepEqual([(await payment(retry)).status, (await payment(retry)).meta.error, (await payment(retry)).meta.credits], ['failed', 'Declined', 50]);
  await hook('order.paid', retry, 'pay_3');
  assert.equal((await credits('D')).bought, 100, 'a second try on the same order still counts');
  assert.equal((await credits('A')).bought, 0, 'other organizations get nothing');
});

test('bought credits are used after the monthly ones, come back on a miss, and stay next month', async () => {
  reset();
  // Someone who did not opt out in an earlier test.
  const ravi = () => { treg['treg.people.search'] = (b) => ({ cost: 2000, output: { people: [person(b.company_domain, { name: 'Ravi Iyer', profile_url: 'https://www.linkedin.com/in/ravi' })] } }); };
  ravi();
  const p = await found('D', [['Bought', 'bought.in'], ['Missed', 'missed.in'], ['Pair', 'pair.in'], ['Pair2', 'pair2.in'], ['Later', 'later.in']]);
  const month = await db(METER).findOne({ where: { key: { $startsWith: `org:${ids.orgD}:2` } } });
  const own = await db(METER).findOne({ where: { key: `org:${ids.orgD}:bought` } });
  await db(METER).update({ where: { id: month.id }, data: { used: 49 } });
  assert.equal((await contact('D', p.Later.id)).status, 200);
  assert.deepEqual([(await credits('D')).remaining, (await credits('D')).bought], [0, 100], 'the last monthly credit goes first');
  assert.equal((await contact('D', p.Bought.id)).status, 200);
  assert.equal((await credits('D')).bought, 99);
  treg['treg.people.search'] = () => ({ cost: 2000, output: { people: [] } });
  assert.equal((await contact('D', p.Missed.id)).body.data.prospect.status, 'no_contact');
  assert.equal((await credits('D')).bought, 99);
  ravi();
  await db(METER).update({ where: { id: own.id }, data: { used: 99 } });
  const last = await Promise.all([contact('D', p.Pair.id), contact('D', p.Pair2.id)]);
  assert.deepEqual(last.map((r) => r.status).sort(), [200, 402], 'the last bought credit cannot be used twice');
  await db(METER).update({ where: { id: month.id }, data: { searches: 100 } });
  assert.equal((await search('D')).status, 200, 'bought credits bring extra searches');
  await db(METER).update({ where: { id: own.id }, data: { used: 40 } });
  await db(METER).update({ where: { id: month.id }, data: { key: `org:${ids.orgD}:past` } });
  const next = await credits('D');
  assert.deepEqual([next.remaining, next.bought], [50, 60]);
});

test('mock mode answers without the network', async () => {
  reset();
  process.env.PROSPECTING_PROVIDER = 'mock';
  const r = await search('B', { what: 'solar' });
  assert.equal(r.body.data.prospects.length, 4);
  for (const p of r.body.data.prospects) assert.equal((await contact('B', p.id)).status, 200);
  assert.equal(calls.length, 0);
  delete process.env.PROSPECTING_PROVIDER;
});

test('funding, word and year filters use the detailed source, page by page, and keep what it says', async () => {
  reset();
  const row = (name, domain, over = {}) => ({ name, domain, industry: 'automotive', keywords: 'electric vehicle', employees: 230, foundedYear: 2017, totalFunding: '8622109209', city: 'Pune', state: 'Maharashtra', country: 'India', ...over });
  let rows = [row('Big Volt', 'bigvolt.in'), row('Unfunded', 'unfunded.in', { totalFunding: null })];
  treg['dropleads.companies.search'] = (b) => ({ cost: 27000, raw: { success: true, data: { companies: rows }, pagination: { page: b.pagination.page, totalPages: 2 } } });
  const before = await credits('D');
  const r = await search('D', { what: 'EV companies', city: 'Pune', size: '11-500', funding: 'any', foundedFrom: 2015, include: 'battery', exclude: 'finance' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const [sent] = calls;
  assert.equal(sent.id, 'dropleads.companies.search');
  assert.equal(sent.headers['X-Treg-Route-Max-Cost'], '0.03');
  assert.deepEqual(sent.body.pagination, { page: 1, limit: 15 });
  assert.deepEqual([sent.body.filters.cities, sent.body.filters.fundingRange, sent.body.filters.customEmployeeRange, sent.body.filters.foundedYear], [{ include: ['Pune'] }, { min: 1 }, { min: 11, max: 500 }, { min: 2015 }]);
  assert.ok(sent.body.filters.keywords.includes('electric vehicle') && sent.body.filters.keywords.includes('battery'));
  assert.deepEqual(sent.body.filters.keywordsExclude, ['finance']);
  assert.deepEqual(r.body.data.prospects.map((p) => [p.name, p.totalFunding, p.foundedYear, p.provider]), [['Big Volt', 8622109209, 2017, 'dropleads']]);
  assert.deepEqual([r.body.data.hasMore, r.body.data.credits.remaining, r.body.data.credits.searchesRemaining], [true, before.remaining, before.searchesRemaining - 1]);

  rows = [row('Big Volt', 'bigvolt.in', { totalFunding: '9000000000' })];
  const next = await api('POST', '/crm-prospecting/search', { ...as('D'), body: { searchId: r.body.data.searchId } });
  assert.equal(calls[1].body.pagination.page, 2);
  assert.deepEqual([next.body.data.hasMore, next.body.data.prospects[0].id, next.body.data.prospects[0].totalFunding], [false, r.body.data.prospects[0].id, 9000000000]);

  await search('D', { size: '51-200' });
  assert.equal(calls[2].id, 'treg.companies.search', 'a plain search keeps the cheaper source');
  const left = (await credits('D')).searchesRemaining;
  treg['dropleads.companies.search'] = () => ({ cost: 0, raw: { success: false } });
  assert.equal((await search('D', { funding: 'any' })).status, 502);
  assert.equal((await credits('D')).searchesRemaining, left, 'a failed search is given back');
  assert.equal((await search('D', { foundedFrom: 3000 })).status, 400);
});
