'use strict';

/**
 * Connect C17: Click-to-WhatsApp ads tracking. Mock fixtures only: no Gupshup / Meta call is ever made
 * (the Gupshup transport is the in-process mock, the Conversions API fetch is injected).
 * Real Strapi on a throwaway SQLite DB.   npm run test:connect-ctwa   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-ctwa-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  GUPSHUP_TRANSPORT: 'mock', AI_PROVIDER: 'mock', AI_EMBEDDINGS_PROVIDER: 'hash',
  META_TOKEN_ENCRYPTION_KEY: 'unit-test-key', META_APP_SECRET: 'unit-secret',
});
delete process.env.REDIS_URL;
delete process.env.GUPSHUP_API_KEY;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

const SECRET = 'whsec_' + crypto.randomBytes(12).toString('hex');
const ctwa = () => require('../../src/utils/connect-ctwa');
const S = () => require('../../src/utils/connect-crm-sync');
const inbox = () => require('../../src/utils/connect-inbox');
const db = (uid) => app.db.query(uid);
const create = (uid, data) => app.entityService.create(uid, { data });
const CONV = 'api::connect.conversation';

async function api(method, url, { token, body, org, rawBody } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}) },
    body: rawBody ?? (body ? JSON.stringify(body) : undefined),
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const as = (k, m, u, b) => api(m, u, { token: ids[`jwt${k}`], org: k === 'Other' ? ids.orgOther : ids.org, body: b });
const hook = (payload) => api('POST', `/connect-whatsapp/webhook/${ids.chWA}/${SECRET}`, { rawBody: JSON.stringify(payload) });

// ---- mock fixtures --------------------------------------------------------------------------------
const AD_A = '120330000000000001';
const AD_B = '120330000000000002';
const referral = (over = {}) => ({ source_type: 'ad', source_id: AD_A, source_url: 'https://fb.me/ad-a', ctwa_clid: 'AfCLID-a-111', headline: 'Spring sale: 20% off', body: 'Chat to claim', media_type: 'image', image_url: 'https://cdn.example/a.jpg', ...over });
let seq = 0;
const gsMessage = (phone, text, ref) => ({
  app: 'WfApp', timestamp: Date.now(), version: 2, type: 'message',
  payload: { id: `ctwa-${++seq}`, source: phone, type: 'text', payload: { text }, sender: { phone, name: `Cust ${phone.slice(-4)}` }, ...(ref ? { referral: ref } : {}) },
});
const convOf = async (phone) => (await db(CONV).findMany({ where: { organization: ids.org, externalContactId: phone }, populate: { contact: true } }))[0];

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  const { addMember } = require('../../src/utils/saas-org');
  const { encryptCredentials } = require('../../src/utils/connect-crypto');
  const appOf = async (slug, name) => {
    const [a] = await app.entityService.findMany('api::app.app', { filters: { slug }, limit: 1 });
    return a || create('api::app.app', { name, slug });
  };
  const apps = [await appOf('connect', 'Connect'), await appOf('crm', 'Grow')];
  const user = (name) => app.plugin('users-permissions').service('user').add({ username: `${name}${Date.now()}`, email: `${name.toLowerCase()}@c17.test`, firstName: name, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  const mkOrg = async (key) => {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `c17-${key}-${Date.now()}` });
    for (const a of apps) await create('api::subscription.subscription', { organization: org.id, app: a.id, status: 'active', planCode: 'free', startDate: new Date() });
    return org.id;
  };
  ids.org = await mkOrg('a');
  ids.orgOther = await mkOrg('b');
  for (const [key, role] of [['Admin', 'Admin'], ['Mem', 'Member']]) {
    const u = await user(key);
    await addMember(app, { orgId: ids.org, userId: u.id, role });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  const o = await user('Other');
  await addMember(app, { orgId: ids.orgOther, userId: o.id, role: 'Admin' });
  ids.jwtOther = app.plugin('users-permissions').service('jwt').issue({ id: o.id });
  const credentials = { apiKey: 'gs_key_test', appName: 'WfApp', sourceNumber: '919800000000', webhookSecret: SECRET };
  ids.chWA = (await create('api::connect.channel', { name: 'WA', type: 'whatsapp', provider: 'gupshup', externalId: '919800000000', status: 'active', organization: ids.org, ...inbox().credentialColumns(credentials, encryptCredentials) })).id;
  // G24 spend rows: AD_A belongs to a known campaign; AD_B has no spend row at all
  await create('api::crm-ad-attribution.crm-ad-spend', { date: new Date().toISOString().slice(0, 10), platform: 'meta', campaignId: 'CMP-1', campaignName: 'Spring CTWA', adId: AD_A, adName: 'Spring video', spend: 1000, currency: 'INR', externalKey: `k-${AD_A}`, organization: ids.org });
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('normalizeReferral: WhatsApp Cloud, camelCase and Messenger shapes; organic links are ignored', () => {
  const n = ctwa().normalizeReferral(referral());
  assert.deepEqual([n.adId, n.ctwaClid, n.headline, n.sourceUrl, n.sourceType, n.mediaType], [AD_A, 'AfCLID-a-111', 'Spring sale: 20% off', 'https://fb.me/ad-a', 'ad', 'image']);
  const g = ctwa().normalizeReferral({ sourceId: AD_B, ctwaClid: 'c-2', sourceUrl: 'https://fb.me/x', headline: 'H', campaignName: 'Camp' });
  assert.deepEqual([g.adId, g.ctwaClid, g.campaignName], [AD_B, 'c-2', 'Camp']);
  const m = ctwa().normalizeReferral({ source: 'ADS', type: 'OPEN_THREAD', ad_id: AD_B, ads_context_data: { ad_title: 'IG title', photo_url: 'https://cdn.example/p.jpg' } });
  assert.deepEqual([m.adId, m.headline, m.mediaUrl], [AD_B, 'IG title', 'https://cdn.example/p.jpg']);
  assert.equal(ctwa().normalizeReferral({ source: 'SHORTLINK', type: 'OPEN_THREAD', ref: 'promo' }), null, 'organic m.me link');
  assert.equal(ctwa().normalizeReferral({ source_type: 'ad' }), null, 'no id');
  assert.equal(ctwa().normalizeReferral(null), null);
  assert.deepEqual([ctwa().fromGupshup({ payload: { referral: { a: 1 } } }), ctwa().fromGupshup({ payload: { payload: { referral: { b: 2 } } } })], [{ a: 1 }, { b: 2 }]);
  assert.equal(ctwa().fromGupshup({ payload: {} }), null);
});

test('Gupshup webhook: the CTWA referral lands on conversation + contact, campaign resolved from G24 spend, first touch wins', async () => {
  const phone = '919812300001';
  assert.equal((await hook(gsMessage(phone, 'Hi, I saw your ad', referral()))).status, 200);
  const conv = await convOf(phone);
  const c = conv.metadata.ctwa;
  assert.deepEqual([c.adId, c.ctwaClid, c.headline, c.campaignId, c.campaignName, c.adName, c.count], [AD_A, 'AfCLID-a-111', 'Spring sale: 20% off', 'CMP-1', 'Spring CTWA', 'Spring video', 1]);
  const contact = await db('api::contact.contact').findOne({ where: { id: conv.contact.id } });
  assert.equal(contact.ctwa.adId, AD_A);
  // a normal follow-up (no referral) changes nothing; the same ad again only counts
  await hook(gsMessage(phone, 'what is the price?'));
  await hook(gsMessage(phone, 'again', referral()));
  assert.equal((await convOf(phone)).metadata.ctwa.count, 2);
  // a different ad later is kept as `latest`; the first touch stays
  await hook(gsMessage(phone, 'other ad', referral({ source_id: AD_B, ctwa_clid: 'AfCLID-b' })));
  const after2 = (await convOf(phone)).metadata.ctwa;
  assert.equal(after2.adId, AD_A);
  assert.equal(after2.latest.adId, AD_B);
  assert.equal((await db('api::contact.contact').findOne({ where: { id: conv.contact.id } })).ctwa.adId, AD_A);
  await S().idle();
});

test('conversation without a referral has no ctwa; the serializer hides the raw click id', async () => {
  const phone = '919812300002';
  await hook(gsMessage(phone, 'organic hello'));
  const plain = await convOf(phone);
  assert.equal(plain.metadata?.ctwa, undefined);
  assert.equal(inbox().serializeConversation(plain).ctwa, null);
  const withAd = inbox().serializeConversation(await inbox().loadConversation(ids.org, (await convOf('919812300001')).id));
  assert.equal(withAd.ctwa.adId, AD_A);
  assert.equal(withAd.ctwa.hasClickId, true);
  assert.ok(!JSON.stringify(withAd.ctwa).includes('AfCLID'), 'click id is never sent to the browser');
});

test('duplicate delivery of the same referral message is idempotent', async () => {
  const phone = '919812300003';
  const p = gsMessage(phone, 'dup', referral());
  await hook(p);
  const r = await hook(p);
  assert.equal(r.body.duplicate, true);
  assert.equal((await convOf(phone)).metadata.ctwa.count, 1);
});

test('lead link: creating the lead stamps metaAttribution (G24 reads it), Lead Ads attribution is never overwritten', async () => {
  const phone = '919812300001';
  const conv = await convOf(phone);
  const res = await as('Admin', 'POST', `/inbox/conversations/${conv.id}/crm/lead`);
  assert.equal(res.status, 201);
  const lead = await db('api::lead-company.lead-company').findOne({ where: { id: res.body.data.lead.id } });
  assert.deepEqual([lead.metaAttribution.source, lead.metaAttribution.adId, lead.metaAttribution.campaignName, lead.metaAttribution.ctwaClid], ['ctwa', AD_A, 'Spring CTWA', 'AfCLID-a-111']);
  assert.equal(lead.sourceDetails.ctwa.adId, AD_A);
  const at = require('../../src/utils/ad-attribution').attributionOfLead(lead);
  assert.deepEqual([at.platform, at.campaignName, at.adId], ['meta', 'Spring CTWA', AD_A]);
  // a lead that already has Lead Ads attribution keeps it
  const phone2 = '919812300004';
  await hook(gsMessage(phone2, 'hello', referral({ source_id: AD_B, ctwa_clid: 'AfCLID-b2' })));
  const c2 = await convOf(phone2);
  const { ingestLead } = require('../../src/utils/lead-ingest');
  const seeded = await ingestLead(app, { orgId: ids.org, source: 'META_ADS', lead: { fullName: 'LeadAds Person', phone: '+919812300004', companyName: 'LA Co' } });
  await db('api::lead-company.lead-company').update({ where: { id: seeded.leadCompanyId }, data: { metaAttribution: { campaignId: 'LA-9', campaignName: 'Lead Ads Camp', adId: 'LA-AD' } } });
  const linked = await as('Admin', 'POST', `/inbox/conversations/${c2.id}/crm/lead`);
  const kept = await db('api::lead-company.lead-company').findOne({ where: { id: linked.body.data.lead.id } });
  assert.equal(kept.metaAttribution.campaignName, 'Lead Ads Camp');
});

test('G24: CTWA leads count cost per sale; an ad with no spend row still groups under its ad id', async () => {
  // won deal for the AD_A lead
  const lead = (await db('api::lead-company.lead-company').findMany({ where: { organization: ids.org } })).find((l) => l.metaAttribution?.adId === AD_A);
  await create('api::deal.deal', { organization: ids.org, name: 'CTWA deal', stage: 'won', value: 5000, leadCompany: lead.id });
  const from = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const to = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const g24 = await as('Admin', 'GET', `/crm-ad-attribution/report?from=${from}&to=${to}`);
  assert.equal(g24.status, 200);
  const camp = g24.body.data.campaigns.find((c) => c.campaignName === 'Spring CTWA');
  assert.equal(camp.sales, 1);
  assert.equal(camp.costPerSale, 1000, 'spend 1000 / 1 sale');
  // pure: a lead whose metaAttribution has only an ad id (no spend row) is still grouped, never dropped
  const A = require('../../src/utils/ad-attribution');
  const r = A.buildReport({ spendRows: [], leads: [{ id: 1, status: 'NEW', metaAttribution: { source: 'ctwa', adId: 'ZZ' } }], deals: [], invoices: [] });
  assert.equal(r.campaigns[0].campaignName, 'CTWA ad ZZ');
  assert.equal(r.unattributed.leads, 0);
});

test('CTWA report: per ad leads, sales, revenue, spend; manager+ only; tenant scoped; range validated', async () => {
  await S().idle();
  const ok = await as('Admin', 'GET', '/connect-ctwa/report');
  assert.equal(ok.status, 200);
  const a = ok.body.data.ads.find((x) => x.adId === AD_A);
  assert.deepEqual([a.campaignName, a.conversations >= 2, a.leads, a.sales, a.revenue, a.spend, a.costPerSale, a.costPerLead, a.roas], ['Spring CTWA', true, 1, 1, 5000, 1000, 1000, 1000, 5]);
  assert.ok(ok.body.data.ads.some((x) => x.adId === AD_B), 'ad without spend still listed');
  assert.ok(!JSON.stringify(ok.body).includes('AfCLID'), 'no click ids in the report');
  assert.equal((await as('Mem', 'GET', '/connect-ctwa/report')).status, 403, 'agents cannot open it');
  assert.equal((await api('GET', '/connect-ctwa/report')).status, 401, 'anonymous');
  assert.deepEqual((await as('Other', 'GET', '/connect-ctwa/report')).body.data.ads, [], 'other org sees nothing');
  assert.equal((await as('Admin', 'GET', '/connect-ctwa/report?from=2026-12-10&to=2026-01-01')).status, 400);
  assert.equal((await as('Admin', 'GET', '/connect-ctwa/report?from=2020-01-01&to=2026-12-01')).status, 400);
  // pure builder
  const r = ctwa().buildReport({ convs: [{ id: 1, ctwa: { adId: 'X', campaignName: 'C' }, leadId: 5 }, { id: 2, ctwa: { adId: 'X' }, leadId: null }], leads: [{ id: 5, status: 'QUALIFIED' }], deals: [{ leadId: 5, stage: 'won', value: 300 }], spendRows: [{ adId: 'X', spend: 100 }, { adId: 'unseen', spend: 999 }] });
  assert.deepEqual([r.ads.length, r.ads[0].conversations, r.ads[0].leads, r.ads[0].sales, r.ads[0].costPerSale, r.totals.spend], [1, 2, 1, 1, 100, 100]);
});

test('Meta Instagram / Messenger referral is mapped through the same capture', async () => {
  const meta = require('../../src/utils/connect-meta');
  const m = meta.mapMessage({ sender: { id: 'u1' }, timestamp: Date.now(), referral: { source: 'ADS', type: 'OPEN_THREAD', ad_id: AD_B, ads_context_data: { ad_title: 'IG ad' } }, message: { mid: 'm-1', text: 'hi' } });
  assert.equal(ctwa().normalizeReferral(m.referral).adId, AD_B);
  assert.equal(meta.mapMessage({ sender: { id: 'u1' }, message: { mid: 'm-2', text: 'x' } }).referral, null);
});

test('G21: a CTWA lead sends a business_messaging event with the unhashed ctwa_clid; Lead Ads path unchanged; no real network', async () => {
  const capi = require('../../src/utils/meta-capi');
  const { encryptToken } = require('../../src/utils/meta-lead-ads');
  const calls = [];
  capi.setFetchImpl(async (url, init) => { calls.push({ url: String(url), body: JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => ({ events_received: 1, fbtrace_id: 'T1' }) }; });
  try {
    const events = [];
    const conn = { id: 1, organization: { id: 7 }, userTokenEnc: 'x', capiEnabled: true, capiPixelId: '123456789012345', capiTokenEnc: encryptToken('tok'), capiCurrency: 'INR', capiMapping: { QUALIFIED: 'QualifiedLead', 'deal.won': 'Purchase' } };
    const fake = {
      log: { warn() {}, info() {}, error() {} },
      entityService: {
        async findMany(uid, o = {}) { if (uid.includes('crm-capi-event')) return events.filter((e) => e.eventId === o.filters?.eventId); if (uid.includes('crm-meta-connection')) return [conn]; return []; },
        async findOne() { return null; },
        async create(uid, { data }) { const r = { id: events.length + 1, ...data }; events.push(r); return r; },
        async update(uid, id, { data }) { return Object.assign(events.find((e) => e.id === id), data); },
      },
    };
    const lead = { id: 21, organization: { id: 7 }, status: 'QUALIFIED', phone: '+919812300001', metaAttribution: { source: 'ctwa', adId: AD_A, ctwaClid: 'AfCLID-a-111' } };
    const r = await capi.onLeadUpdated(fake, { orgId: 7, before: { ...lead, status: 'NEW' }, after: lead });
    assert.equal(r.status, 'sent');
    const ev = calls[0].body.data[0];
    assert.equal(ev.action_source, 'business_messaging');
    assert.equal(ev.messaging_channel, 'whatsapp');
    assert.equal(ev.user_data.ctwa_clid, 'AfCLID-a-111');
    assert.match(calls[0].url, /graph\.facebook\.com|\/123456789012345\/events/);
    assert.equal(events[0].metaLeadId, null);
    // a plain WhatsApp lead (no click id, no Meta lead id) is still skipped
    const plain = { ...lead, id: 22, metaAttribution: null };
    assert.equal(await capi.onLeadUpdated(fake, { orgId: 7, before: { ...plain, status: 'NEW' }, after: plain }), null);
    // Lead Ads event shape is untouched
    const la = capi.buildEvent({ eventName: 'QualifiedLead', eventId: 'e', userData: { lead_id: 'L1' } });
    assert.equal(la.action_source, 'system_generated');
    assert.equal(la.messaging_channel, undefined);
  } finally {
    capi.setFetchImpl(null);
  }
  // the Gupshup transport was the in-process mock: it never reached the network
  const gs = require('../../src/utils/connect-whatsapp/gupshup');
  assert.ok(Array.isArray(gs.getTransport().calls), 'mock transport in use');
});
