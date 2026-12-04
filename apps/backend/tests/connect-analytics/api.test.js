'use strict';

/** Connect C19 analytics API on a real Strapi + throwaway SQLite: role gating, org isolation, filters, range edges, truncation. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-analytics-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  CONNECT_ANALYTICS_TTL_MS: '0',
});
delete process.env.REDIS_URL;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

async function api(url, key) {
  const res = await fetch(`${base}/api${url}`, { headers: { Authorization: `Bearer ${ids[`jwt${key}`]}`, 'X-Organization-Id': String(key === 'Other' ? ids.orgOther : ids.org) } });
  let body = null;
  try { body = await res.json(); } catch { /* empty */ }
  return { status: res.status, body };
}
const create = (uid, data) => app.db.query(uid).create({ data });
const Q = '?from=2026-03-01&to=2026-03-31';
const at = (iso, o = {}) => ({ status: 'open', createdAt: new Date(iso), organization: ids.org, channel: ids.ch, ...o });

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  const { addMember } = require('../../src/utils/saas-org');
  let [connectApp] = await app.entityService.findMany('api::app.app', { filters: { slug: 'connect' }, limit: 1 });
  if (!connectApp) connectApp = await app.entityService.create('api::app.app', { data: { name: 'Connect', slug: 'connect' } });
  const user = (name) => app.plugin('users-permissions').service('user').add({ username: `${name}${Date.now()}`, email: `${name.toLowerCase()}@an.test`, firstName: name, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  const mkOrg = async (key) => {
    const org = await app.entityService.create('api::organization.organization', { data: { name: `Org ${key}`, slug: `an-${key}-${Date.now()}` } });
    await app.entityService.create('api::subscription.subscription', { data: { organization: org.id, app: connectApp.id, status: 'active', planCode: 'free', startDate: new Date() } });
    return org.id;
  };
  ids.org = await mkOrg('a');
  ids.orgOther = await mkOrg('b');
  for (const [key, role] of [['Admin', 'Admin'], ['Mgr', 'Manager'], ['Agent', 'Member']]) {
    const u = await user(key);
    ids[`user${key}`] = u.id;
    await addMember(app, { orgId: ids.org, userId: u.id, role });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  const other = await user('Other');
  await addMember(app, { orgId: ids.orgOther, userId: other.id, role: 'Admin' });
  ids.jwtOther = app.plugin('users-permissions').service('jwt').issue({ id: other.id });
  ids.ch = (await create('api::connect.channel', { name: 'WA', type: 'whatsapp', provider: 'none', externalId: 'an-1', status: 'active', organization: ids.org })).id;
  ids.ch2 = (await create('api::connect.channel', { name: 'Web', type: 'webchat', provider: 'none', externalId: 'an-2', status: 'active', organization: ids.org })).id;
  const chOther = (await create('api::connect.channel', { name: 'WA', type: 'whatsapp', provider: 'none', externalId: 'an-3', status: 'active', organization: ids.orgOther })).id;
  await create('api::connect.conversation', at('2026-03-10T10:00:00Z', { assignee: ids.userAgent, firstRespondedAt: new Date('2026-03-10T10:03:00Z'), firstResponseDueAt: new Date('2026-03-10T10:30:00Z') }));
  await create('api::connect.conversation', at('2026-03-10T11:00:00Z', { assignee: ids.userMgr, status: 'resolved', firstRespondedAt: new Date('2026-03-10T11:10:00Z'), resolvedAt: new Date('2026-03-10T12:00:00Z'), firstResponseDueAt: new Date('2026-03-10T11:05:00Z') }));
  await create('api::connect.conversation', at('2026-03-20T09:00:00Z', { channel: ids.ch2 }));
  await create('api::connect.conversation', at('2026-03-31T23:59:59Z'));
  await create('api::connect.conversation', at('2026-04-01T00:00:00Z')); // just outside the range
  await create('api::connect.conversation', { status: 'open', createdAt: new Date('2026-03-10T10:00:00Z'), organization: ids.orgOther, channel: chOther }); // other org
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('role gating: agents get 403, managers and admins 200, anonymous 401', async () => {
  for (const ep of ['summary', 'timeseries', 'agents']) {
    assert.equal((await api(`/connect-analytics/${ep}${Q}`, 'Agent')).status, 403, ep);
    assert.equal((await api(`/connect-analytics/${ep}${Q}`, 'Mgr')).status, 200, ep);
    assert.equal((await api(`/connect-analytics/${ep}${Q}`, 'Admin')).status, 200, ep);
  }
  const anon = await fetch(`${base}/api/connect-analytics/summary${Q}`);
  assert.ok([401, 403].includes(anon.status));
});

test('summary: org-scoped, inclusive range edges, SLA and response maths', async () => {
  const r = await api(`/connect-analytics/summary${Q}`, 'Mgr');
  const d = r.body.data;
  assert.equal(d.total, 4, 'Mar 31 23:59:59 in, Apr 1 00:00 out, other org out');
  assert.deepEqual(d.byStatus, { open: 3, pending: 0, resolved: 1 });
  assert.equal(d.firstResponse.count, 2);
  assert.equal(d.firstResponse.medianSeconds, 390);
  assert.equal(d.firstResponse.awaiting, 2);
  assert.equal(d.resolution.medianSeconds, 3600);
  assert.equal(d.sla.tracked, 2);
  assert.equal(d.sla.breached, 1);
  assert.equal(d.campaignRoi.available, false);
  assert.equal(r.body.meta.truncated, false);
});

test('cross-org isolation: other org sees only its own, ignores foreign ids', async () => {
  const o = await api(`/connect-analytics/summary${Q}`, 'Other');
  assert.equal(o.body.data.total, 1);
  const spoof = await api(`/connect-analytics/summary${Q}&channelId=${ids.ch}`, 'Other');
  assert.equal(spoof.body.data.total, 0, "another org's channel id yields nothing");
});

test('filters: channel, agent, time zone bucketing, bad input', async () => {
  assert.equal((await api(`/connect-analytics/summary${Q}&channelId=${ids.ch2}`, 'Mgr')).body.data.total, 1);
  assert.equal((await api(`/connect-analytics/summary${Q}&agentId=${ids.userAgent}`, 'Mgr')).body.data.total, 1);
  const lb = (await api(`/connect-analytics/agents${Q}`, 'Mgr')).body.data;
  assert.deepEqual(lb.map((x) => x.userId).sort(), [ids.userAgent, ids.userMgr].sort());
  const ts = (await api(`/connect-analytics/timeseries${Q}`, 'Mgr')).body.data;
  assert.equal(ts.length, 31);
  assert.equal(ts.find((x) => x.date === '2026-03-10').count, 2);
  const kolkata = (await api(`/connect-analytics/timeseries?from=2026-03-31&to=2026-04-01&tz=Asia/Kolkata`, 'Mgr')).body.data;
  assert.equal(kolkata.find((x) => x.date === '2026-04-01').count, 2, '23:59:59Z on the 31st is the next morning in IST');
  assert.equal((await api('/connect-analytics/summary?from=2026-03-31&to=2026-03-01', 'Mgr')).status, 400);
  assert.equal((await api(`/connect-analytics/summary${Q}&tz=Nope/Zone`, 'Mgr')).status, 400);
  assert.equal((await api(`/connect-analytics/summary${Q}&channelId=abc`, 'Mgr')).status, 400);
});
