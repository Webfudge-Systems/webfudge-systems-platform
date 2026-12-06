'use strict';

/**
 * G24 ad-to-revenue attribution, against a real Strapi on a throwaway SQLite database.
 *   npm run test:ad-attribution   (from apps/backend)
 *
 * Acceptance: cost per sale per Meta campaign for a date range. No external service is called.
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-ad-attribution-${process.pid}-${Date.now()}.db`;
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
});
delete process.env.RESEND_API_KEY;
delete process.env.REDIS_URL;

let app;
let base;
const ids = {};
const DAY = 24 * 3600 * 1000;
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

async function api(method, url, { token, body, org, ip } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(org ? { 'X-Organization-Id': String(org) } : {}),
      ...(ip ? { 'X-Forwarded-For': ip } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* empty body */
  }
  return { status: res.status, body: json };
}

const create = (uid, data) => app.entityService.create(uid, { data });
const asA = (method, url, body) => api(method, url, { token: ids.jwtA, org: ids.orgA, body });
const asB = (method, url, body) => api(method, url, { token: ids.jwtB, org: ids.orgB, body });

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  const ctx = await compileStrapi();
  app = await createStrapi(ctx).load();
  app.server.mount();
  await new Promise((resolve) => app.server.httpServer.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;

  const { addMember } = require('../../src/utils/saas-org');
  const [crmApp] = await app.entityService.findMany('api::app.app', { filters: { slug: 'crm' }, limit: 1 });
  assert.ok(crmApp, 'SaaS catalog seeded the crm app');

  const user = async (name) =>
    app.plugin('users-permissions').service('user').add({
      username: `${name}${Date.now()}`,
      email: `${name.toLowerCase()}@adattr.test`,
      firstName: name,
      password: 'Passw0rd!x',
      confirmed: true,
      provider: 'local',
    });
  const jwt = (id) => app.plugin('users-permissions').service('jwt').issue({ id });

  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `adx-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    await create('api::subscription.subscription', { organization: org.id, app: crmApp.id, status: 'active', planCode: 'free', startDate: new Date() });
    const u = await user(`Rep${key}`);
    ids[`user${key}`] = u.id;
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`jwt${key}`] = jwt(u.id);
  }

});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const suffix of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + suffix, { force: true });
});

const today = () => new Date().toISOString().slice(0, 10);
const A = require('../../src/utils/ad-attribution');

test('pure: CSV parsing, Meta export headers, row validation', () => {
  const { rows } = A.csvToRows('Day,Campaign name,Ad name,Amount spent (INR),Clicks\n2026-12-01,"Spring, Offer",Video A,"1,200.50",30\n');
  assert.equal(rows[0].campaignName, 'Spring, Offer');
  const { row } = A.normalizeSpendRow(rows[0], { source: 'csv' });
  assert.equal(row.spend, 1200.5);
  assert.equal(row.platform, 'meta');
  assert.ok(A.csvToRows('foo,bar\n1,2').error, 'needs date + spend');
  assert.ok(A.normalizeSpendRow({ date: '2026-02-31', spend: 1, campaignName: 'x' }).error, 'impossible date');
  assert.ok(A.normalizeSpendRow({ date: '2026-12-01', spend: 1 }).error, 'campaign required');
});

test('pure: leads map to campaigns by Meta attribution and by UTM', () => {
  assert.equal(A.attributionOfLead({ metaAttribution: { campaignId: '9', campaignName: 'C' } }).platform, 'meta');
  const u = A.attributionOfLead({ sourceDetails: { utm: { utm_source: 'google', utm_campaign: 'Brand' } } });
  assert.deepEqual([u.platform, u.campaignName], ['google', 'Brand']);
  assert.equal(A.attributionOfLead({ sourceDetails: { utm_source: 'facebook', utm_campaign: 'Flat' } }).platform, 'meta');
  assert.equal(A.attributionOfLead({ sourceDetails: {} }), null);
});

test('pure: report math, divide-by-zero, invoice vs deal value', () => {
  const r = A.buildReport({
    spendRows: [{ platform: 'meta', campaignId: 'c1', campaignName: 'One', adId: 'a1', adName: 'Ad', spend: 1000, currency: 'INR' }, { platform: 'meta', campaignId: 'c2', campaignName: 'Two', spend: 50 }],
    leads: [
      { id: 1, status: 'NEW', metaAttribution: { campaignId: 'c1', adId: 'a1' } },
      { id: 2, status: 'QUALIFIED', metaAttribution: { campaignName: 'One' } },
      { id: 3, status: 'NEW', sourceDetails: {} },
    ],
    deals: [{ id: 10, stage: 'won', value: 999, leadId: 2 }, { id: 11, stage: 'lost', value: 5, leadId: 1 }],
    invoices: [{ dealId: 10, status: 'PAID', total: 4000 }, { dealId: 10, status: 'DRAFT', total: 7000 }],
  });
  const one = r.campaigns.find((c) => c.campaignId === 'c1');
  assert.deepEqual([one.leads, one.qualifiedLeads, one.sales, one.revenue], [2, 2, 1, 4000]);
  assert.deepEqual([one.costPerLead, one.costPerQualifiedLead, one.costPerSale, one.roas], [500, 500, 1000, 4]);
  assert.equal(one.creatives[0].leads, 1);
  const two = r.campaigns.find((c) => c.campaignId === 'c2');
  assert.equal(two.costPerSale, null, 'no sales -> null, not Infinity');
  assert.equal(r.unattributed.leads, 1);
});

test('API: manual + CSV spend, report cost per sale per Meta campaign, org isolation', async () => {
  // Meta lead-ads leads in org A: two for campaign X (one wins, invoiced), one for Y, one organic
  const lead = (name, meta, status = 'NEW') => create('api::lead-company.lead-company', { companyName: name, organization: ids.orgA, status, source: 'META_LEAD_ADS', ...(meta ? { metaAttribution: meta } : {}) });
  const l1 = await lead('Won Co', { campaignId: 'cx', campaignName: 'Campaign X', adId: 'ax1', adName: 'Video' }, 'CONVERTED');
  await lead('Open Co', { campaignId: 'cx', campaignName: 'Campaign X', adId: 'ax2', adName: 'Static' });
  await lead('Y Co', { campaignId: 'cy', campaignName: 'Campaign Y' });
  await lead('Organic Co', null);
  const deal = await create('api::deal.deal', { name: 'Won deal', value: 1000, stage: 'won', organization: ids.orgA, leadCompany: l1.id });
  await create('api::invoice.invoice', { invoiceNumber: `INV-${Date.now()}`, status: 'PAID', total: 9000, amountPaid: 9000, deal: deal.id, organization: ids.orgA });

  const d = today();
  let res = await asA('POST', '/crm-ad-attribution/spend', { date: d, platform: 'meta', campaignId: 'cx', campaignName: 'Campaign X', adId: 'ax1', adName: 'Video', spend: 2000 });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual([res.body.data.created, res.body.data.updated], [1, 0]);
  res = await asA('POST', '/crm-ad-attribution/spend', { date: d, platform: 'meta', campaignId: 'cx', campaignName: 'Campaign X', adId: 'ax1', spend: 3000 });
  assert.deepEqual([res.body.data.created, res.body.data.updated], [0, 1], 'same day + ad updates, no double count');
  res = await asA('POST', '/crm-ad-attribution/spend/import', { csv: `date,campaign_name,ad_name,spend\n${d},Campaign X,Static,500\n${d},Campaign Y,,700\nbad-date,Z,,1\n` });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual([res.body.data.created, res.body.data.skipped], [2, 1]);

  res = await asA('GET', `/crm-ad-attribution/report?from=${d}&to=${d}&platform=meta`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const x = res.body.data.campaigns.find((c) => c.campaignName === 'Campaign X');
  assert.equal(x.spend, 3500);
  assert.deepEqual([x.leads, x.sales, x.revenue, x.costPerSale, x.costPerLead], [2, 1, 9000, 3500, 1750]);
  assert.equal(x.roas, 2.57);
  assert.equal(x.creatives.length, 2);
  const y = res.body.data.campaigns.find((c) => c.campaignName === 'Campaign Y');
  assert.deepEqual([y.spend, y.leads, y.costPerSale], [700, 1, null]);
  assert.equal(res.body.data.unattributed.leads, 1);

  // other org sees none of it
  res = await asB('GET', `/crm-ad-attribution/report?from=${d}&to=${d}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.campaigns.length, 0);
  assert.equal(res.body.data.totals.spend, 0);
  const rowA = (await asA('GET', `/crm-ad-attribution/spend?from=${d}&to=${d}`)).body.data[0];
  assert.equal((await asB('DELETE', `/crm-ad-attribution/spend/${rowA.id}`)).status, 404, 'cannot delete another org row');
  assert.equal((await asA('DELETE', `/crm-ad-attribution/spend/${rowA.id}`)).status, 200);
});

test('API: mock adapter works offline; real adapters say not connected; auth required', async () => {
  const d = today();
  let res = await asA('POST', '/crm-ad-attribution/sync', { adapter: 'mock', from: d, to: d });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.created, 3);
  res = await asA('POST', '/crm-ad-attribution/sync', { adapter: 'meta', from: d, to: d });
  assert.equal(res.status, 400);
  assert.match(res.body.error.message, /not connected/);
  assert.equal((await asA('POST', '/crm-ad-attribution/sync', { adapter: 'nope' })).status, 400);
  assert.equal((await asA('GET', '/crm-ad-attribution/report?from=2026-12-05&to=2026-12-01')).status, 400);
  assert.equal((await api('GET', '/crm-ad-attribution/report')).status, 401);
});
