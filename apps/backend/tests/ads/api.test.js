'use strict';

/** Fudge Ads API on a real Strapi + throwaway SQLite: app gating, roles, plan limits and gates, org isolation, the builder rules, reports, leads to Grow. Mock provider only. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-ads-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
});
delete process.env.REDIS_URL;
delete process.env.ADS_TRANSPORT; // the mock provider is the default; the tests must never reach a real ad API

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

/** who: 'Admin' | 'Mgr' | 'View' in org A; 'BAdmin' in org B (Pro plan); 'CAdmin' in org C (no Ads). */
async function call(method, url, who, body) {
  const org = who.startsWith('B') ? ids.orgB : who.startsWith('C') ? ids.orgC : ids.orgA;
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ids[`jwt${who}`]}`, 'X-Organization-Id': String(org) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const code = (r) => r.body?.error?.details?.code || r.body?.error?.code || JSON.stringify(r.body?.error || {});

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  const { addMember } = require('../../src/utils/saas-org');
  const appRow = async (slug, name) => {
    const [found] = await app.entityService.findMany('api::app.app', { filters: { slug }, limit: 1 });
    return found || app.entityService.create('api::app.app', { data: { name, slug } });
  };
  const adsApp = await appRow('ads', 'Ads');
  const crmApp = await appRow('crm', 'CRM');
  const mkOrg = async (key, subs) => {
    const org = await app.entityService.create('api::organization.organization', { data: { name: `Org ${key}`, slug: `ads-${key}-${Date.now()}` } });
    for (const [appId, planCode] of subs) await app.entityService.create('api::subscription.subscription', { data: { organization: org.id, app: appId, status: 'active', planCode, startDate: new Date() } });
    return org.id;
  };
  ids.orgA = await mkOrg('a', [[adsApp.id, 'professional'], [crmApp.id, 'professional']]);
  ids.orgB = await mkOrg('b', [[adsApp.id, 'standard']]);
  ids.orgC = await mkOrg('c', [[crmApp.id, 'professional']]);
  const user = (name) => app.plugin('users-permissions').service('user').add({ username: `${name}${Date.now()}`, email: `${name.toLowerCase()}@ads.test`, firstName: name, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  for (const [key, org, role] of [['Admin', 'orgA', 'Admin'], ['Mgr', 'orgA', 'Manager'], ['View', 'orgA', 'Member'], ['BAdmin', 'orgB', 'Admin'], ['CAdmin', 'orgC', 'Admin']]) {
    const u = await user(key);
    await addMember(app, { orgId: ids[org], userId: u.id, role });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('an organization without the Ads subscription is refused; anonymous callers too', async () => {
  const r = await call('GET', '/ads/campaigns', 'CAdmin');
  assert.equal(r.status, 403);
  assert.match(JSON.stringify(r.body), /APP_NOT_SUBSCRIBED/);
  const anon = await fetch(`${base}/api/ads/campaigns`);
  assert.ok([401, 403].includes(anon.status));
});

test('roles: viewers read, managers edit, only admins connect accounts', async () => {
  assert.equal((await call('GET', '/ads/campaigns', 'View')).status, 200);
  assert.equal((await call('GET', '/ads/overview', 'View')).status, 200);
  assert.equal((await call('POST', '/ads/accounts', 'View', { provider: 'meta', externalId: 'act_TEST_1001' })).status, 403);
  assert.equal((await call('POST', '/ads/accounts', 'Mgr', { provider: 'meta', externalId: 'act_TEST_1001' })).status, 403);
  assert.equal((await call('GET', '/ads/accounts/discover?provider=meta', 'Mgr')).status, 403);
  const d = await call('GET', '/ads/accounts/discover?provider=meta', 'Admin');
  assert.equal(d.status, 200);
  assert.ok(d.body.data.accounts.length >= 2);
});

test('connecting an account runs the mock sync: sample campaigns, 60 days of numbers, test mode flag', async () => {
  const r = await call('POST', '/ads/accounts', 'Admin', { provider: 'meta', externalId: 'act_TEST_1001', autoPushLeads: false });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  ids.account = r.body.data.id;
  const accounts = (await call('GET', '/ads/accounts', 'View')).body.data;
  assert.equal(accounts.length, 1);
  assert.equal(accounts[0].testMode, true);
  const campaigns = (await call('GET', '/ads/campaigns', 'View')).body.data;
  assert.ok(campaigns.length >= 3);
  const again = await call('POST', '/ads/accounts', 'Admin', { provider: 'meta', externalId: 'act_TEST_1001' });
  assert.equal(again.status, 409, 'the same ad account cannot be connected twice');
});

test('plan limit: the Pro plan allows one ad account', async () => {
  assert.equal((await call('POST', '/ads/accounts', 'BAdmin', { provider: 'meta', externalId: 'act_TEST_1001' })).status, 201);
  const second = await call('POST', '/ads/accounts', 'BAdmin', { provider: 'meta', externalId: 'act_TEST_2002' });
  assert.equal(second.status, 402);
  assert.equal(code(second), 'PLAN_AD_ACCOUNT_LIMIT');
});

test('organizations never see each other: lists are scoped, foreign ids are 404', async () => {
  const mine = (await call('GET', '/ads/campaigns', 'View')).body.data;
  const theirs = (await call('GET', '/ads/campaigns', 'BAdmin')).body.data;
  assert.ok(mine.length && theirs.length);
  const mineIds = new Set(mine.map((c) => c.id));
  assert.ok(theirs.every((c) => !mineIds.has(c.id)));
  ids.campaignA = mine[0].id;
  assert.equal((await call('GET', `/ads/campaigns/${ids.campaignA}`, 'BAdmin')).status, 404);
  assert.equal((await call('POST', `/ads/campaigns/${ids.campaignA}/pause`, 'BAdmin')).status, 404);
});

test('builder: a draft saves with problems, publishing reports every issue, a fixed draft publishes', async () => {
  const creative = await call('POST', '/ads/creatives', 'Mgr', { accountId: ids.account, name: 'Hero', type: 'image', assetUrl: 'https://example.com/a.jpg', aspect: '1:1' });
  assert.equal(creative.status, 201, JSON.stringify(creative.body));
  assert.equal((await call('POST', '/ads/creatives', 'View', { accountId: ids.account, name: 'x', type: 'image', assetUrl: 'https://example.com/a.jpg' })).status, 403);
  const draft = {
    accountId: ids.account, name: 'Test launch', objective: 'leads', budgetType: 'daily', budget: 20,
    adSets: [{ name: 'Set', placements: ['facebook_feed'], targeting: { countries: ['IN'], ageMin: 18, ageMax: 40 }, ads: [{ name: 'Ad', headline: 'x'.repeat(41), primaryText: 'Hello', destinationUrl: 'example.com', callToAction: 'LEARN_MORE', creativeId: creative.body.data.id }] }],
  };
  const saved = await call('POST', '/ads/campaigns', 'Mgr', draft);
  assert.equal(saved.status, 201, JSON.stringify(saved.body));
  assert.equal(saved.body.data.status, 'draft');
  const id = saved.body.data.id;
  assert.equal((await call('POST', `/ads/campaigns/${id}/publish`, 'View')).status, 403);
  const bad = await call('POST', `/ads/campaigns/${id}/publish`, 'Mgr');
  assert.equal(bad.status, 422);
  assert.equal(code(bad), 'VALIDATION');
  const issues = bad.body.error.details.issues.map((i) => i.message).join(' | ');
  assert.match(issues, /daily budget/i);
  assert.match(issues, /headline/i);
  assert.match(issues, /http/i);
  const fixed = { ...draft, budget: 500, adSets: [{ ...draft.adSets[0], ads: [{ ...draft.adSets[0].ads[0], headline: 'Fresh', destinationUrl: 'https://example.com' }] }] };
  assert.equal((await call('PUT', `/ads/campaigns/${id}`, 'Mgr', fixed)).status, 200);
  const ok = await call('POST', `/ads/campaigns/${id}/publish`, 'Mgr');
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.ok(['active', 'scheduled'].includes(ok.body.data.status));
  const paused = await call('POST', `/ads/campaigns/${id}/pause`, 'Mgr');
  assert.equal(paused.body.data.status, 'paused');
  assert.equal((await call('POST', `/ads/campaigns/${id}/resume`, 'Mgr')).status, 200);
  assert.equal((await call('DELETE', `/ads/creatives/${creative.body.data.id}`, 'Mgr')).status, 409, 'a creative in use cannot be deleted');
});

test('reports: totals add up, breakdowns need the Business plan', async () => {
  const r = await call('GET', '/ads/reports', 'View');
  assert.equal(r.status, 200);
  const d = r.body.data;
  assert.ok(d.totals.spend > 0);
  assert.ok(Math.abs(d.series.reduce((n, s) => n + s.spend, 0) - d.totals.spend) < 0.5, 'daily series sums to the total');
  const split = await call('GET', '/ads/reports?breakdown=age', 'View');
  assert.equal(split.status, 200);
  assert.ok(split.body.data.breakdownRows.length >= 3);
  const pro = await call('GET', '/ads/reports?breakdown=age', 'BAdmin');
  assert.equal(pro.status, 402);
  assert.equal(code(pro), 'PLAN_FEATURE_REQUIRED');
  assert.equal((await call('GET', '/ads/reports', 'BAdmin')).status, 200);
  const bAccount = (await call('GET', '/ads/accounts', 'BAdmin')).body.data[0].id;
  const lookalike = await call('POST', '/ads/audiences', 'BAdmin', { accountId: bAccount, name: 'Look', type: 'lookalike', definition: {} });
  assert.equal(lookalike.status, 402);
  assert.equal(code(lookalike), 'PLAN_FEATURE_REQUIRED');
});

test('leads reach Grow once, only managers can send them, and Grow is required', async () => {
  const sync = await call('POST', `/ads/accounts/${ids.account}/sync`, 'Mgr');
  assert.equal(sync.status, 200, JSON.stringify(sync.body));
  const before = (await call('GET', '/ads/leads', 'View')).body.data;
  assert.ok(before.length > 0 && before.every((l) => l.status === 'new'), 'manual push mode keeps leads waiting');
  assert.equal((await call('POST', '/ads/leads/push', 'View', {})).status, 403);
  const noGrow = await call('POST', '/ads/leads/push', 'BAdmin', {});
  assert.equal(noGrow.status, 422);
  assert.equal(code(noGrow), 'GROW_NOT_AVAILABLE');
  const pushed = await call('POST', '/ads/leads/push', 'Mgr', {});
  assert.equal(pushed.status, 200, JSON.stringify(pushed.body));
  assert.equal(pushed.body.data.pushed + pushed.body.data.merged, before.length);
  const after = (await call('GET', '/ads/leads', 'View')).body.data;
  assert.ok(after.every((l) => ['pushed', 'merged'].includes(l.status)));
  const second = await call('POST', '/ads/leads/push', 'Mgr', {});
  assert.equal(second.body.data.pushed + second.body.data.merged, 0, 'a second push sends nothing');
});

test('Google Ads (mock) connects, uses its own rules, and Search ads need no image', async () => {
  const d = await call('GET', '/ads/accounts/discover?provider=google', 'Admin');
  assert.equal(d.status, 200, JSON.stringify(d.body));
  assert.ok(d.body.data.accounts.every((a) => a.externalId.startsWith('gads_TEST_')));
  const providers = (await call('GET', '/ads/providers', 'View')).body.data;
  assert.equal(providers.find((p) => p.key === 'google').available, true);
  assert.equal(providers.find((p) => p.key === 'google').capabilities.headlineMax, 30);
  const c = await call('POST', '/ads/accounts', 'Admin', { provider: 'google', externalId: 'gads_TEST_123-456-7890' });
  assert.equal(c.status, 201, JSON.stringify(c.body));
  ids.googleAccount = c.body.data.id;
  assert.equal(c.body.data.provider, 'google');
  assert.equal(c.body.data.testMode, true);
  const all = (await call('GET', '/ads/campaigns', 'View')).body.data;
  const google = all.filter((x) => x.account?.id === ids.googleAccount || x.account === ids.googleAccount);
  assert.ok(google.length >= 3, 'sample Google campaigns are created');

  const draft = (over = {}) => ({
    accountId: ids.googleAccount, name: 'Search test', objective: 'leads', budgetType: 'daily', budget: 60,
    adSets: [{ name: 'Search set', placements: ['google_search'], targeting: { countries: ['IN'], ageMin: 18, ageMax: 54 }, ads: [{ name: 'Ad', headline: 'Trusted local service', primaryText: 'Book online in two minutes.', destinationUrl: 'https://example.com', callToAction: 'GET_QUOTE' }] }],
    ...over,
  });
  const ok = await call('POST', '/ads/campaigns', 'Mgr', draft());
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  const published = await call('POST', `/ads/campaigns/${ok.body.data.id}/publish`, 'Mgr');
  assert.equal(published.status, 200, `a text-only Search ad needs no creative: ${JSON.stringify(published.body)}`);

  const bad = draft({ budget: 40 });
  bad.adSets[0].targeting.ageMin = 16;
  bad.adSets[0].ads[0].headline = 'x'.repeat(31);
  bad.adSets[0].ads[0].primaryText = 'y'.repeat(91);
  const saved = await call('POST', '/ads/campaigns', 'Mgr', bad);
  const r = await call('POST', `/ads/campaigns/${saved.body.data.id}/publish`, 'Mgr');
  assert.equal(r.status, 422);
  const issues = r.body.error.details.issues.map((i) => i.message).join(' | ');
  assert.match(issues, /at least 50/);
  assert.match(issues, /minimum age is 18/);
  assert.match(issues, /30 characters/);
  assert.match(issues, /90 characters/);

  const display = draft();
  display.adSets[0].placements = ['display_network'];
  const dsaved = await call('POST', '/ads/campaigns', 'Mgr', display);
  const dr = await call('POST', `/ads/campaigns/${dsaved.body.data.id}/publish`, 'Mgr');
  assert.equal(dr.status, 422);
  assert.match(JSON.stringify(dr.body), /Display, YouTube and Discover ads need an image or video/);
});

test('creative upload: a stored file becomes a creative, wrong types and sizes are refused', async () => {
  const file = (data) => app.entityService.create('plugin::upload.file', { data: { name: 'f', hash: `f_${Math.random().toString(36).slice(2)}`, ext: '.x', provider: 'local', size: 100, folderPath: '/', ...data } });
  const img = await file({ name: 'banner.png', mime: 'image/png', url: '/uploads/banner.png', width: 1200, height: 628 });
  const ok = await call('POST', '/ads/creatives', 'Mgr', { accountId: ids.account ?? ids.googleAccount, name: 'Banner', fileId: img.id });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.data.type, 'image');
  assert.equal(ok.body.data.aspect, '1.91:1', 'the shape is read from the image');
  assert.equal(ok.body.data.assetUrl, '/uploads/banner.png');
  const video = await file({ name: 'reel.mp4', mime: 'video/mp4', url: '/uploads/reel.mp4', size: 5000 });
  const v = await call('POST', '/ads/creatives', 'Mgr', { accountId: ids.googleAccount, name: 'Reel', fileId: video.id, aspect: '9:16' });
  assert.equal(v.status, 201, JSON.stringify(v.body));
  assert.equal(v.body.data.type, 'video');
  assert.equal(v.body.data.thumbnailUrl, null);
  const pdf = await file({ name: 'a.pdf', mime: 'application/pdf', url: '/uploads/a.pdf' });
  const bad = await call('POST', '/ads/creatives', 'Mgr', { accountId: ids.googleAccount, name: 'Doc', fileId: pdf.id });
  assert.equal(bad.status, 415);
  const big = await file({ name: 'big.png', mime: 'image/png', url: '/uploads/big.png', size: 11 * 1024 });
  assert.equal((await call('POST', '/ads/creatives', 'Mgr', { accountId: ids.googleAccount, name: 'Big', fileId: big.id })).status, 413);
  assert.equal((await call('POST', '/ads/creatives', 'Mgr', { accountId: ids.googleAccount, name: 'None', fileId: 99999 })).status, 400);
  assert.equal((await call('POST', '/ads/creatives', 'Mgr', { accountId: ids.googleAccount, name: 'Empty' })).status, 400, 'a creative needs a file or a link');
  assert.equal((await call('POST', '/ads/creatives', 'View', { accountId: ids.googleAccount, name: 'x', fileId: img.id })).status, 403);
});

test('disconnecting an account pauses its live campaigns and keeps history', async () => {
  const gone = await call('DELETE', `/ads/accounts/${ids.account}`, 'Admin');
  assert.equal(gone.status, 200, JSON.stringify(gone.body));
  const campaigns = (await call('GET', '/ads/campaigns', 'View')).body.data;
  const ofAccount = campaigns.filter((c) => (c.account?.id ?? c.account) === ids.account);
  assert.ok(ofAccount.length > 0, 'history is kept');
  assert.ok(ofAccount.every((c) => c.status !== 'active'));
  assert.ok(campaigns.some((c) => (c.account?.id ?? c.account) === ids.googleAccount && c.status === 'active'), 'other accounts are untouched');
});
