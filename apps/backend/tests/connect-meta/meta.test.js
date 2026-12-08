'use strict';

/**
 * Connect C10: Instagram DM + Facebook Messenger. Real Strapi on a throwaway SQLite DB, MOCK Graph transport only.
 *   npm run test:connect-meta   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-meta-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
const APP_SECRET = 'test-app-secret-' + crypto.randomBytes(8).toString('hex');
const VERIFY = 'test-verify-' + crypto.randomBytes(8).toString('hex');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  AI_PROVIDER: 'mock', AI_EMBEDDINGS_PROVIDER: 'hash', META_GRAPH_MODE: 'mock', META_APP_SECRET: APP_SECRET, META_WEBHOOK_VERIFY_TOKEN: VERIFY,
});
delete process.env.REDIS_URL;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};
const graph = require('../../src/utils/connect-meta/graph');
const { evaluateWindow } = require('../../src/utils/connect-meta/window');
const transport = graph.createMockTransport();
graph.setTransport(transport);

async function raw(method, url, { token, body, org, headers = {}, rawBody } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}), ...headers },
    body: rawBody ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, body: json, text };
}
const asA = (m, u, b) => raw(m, u, { token: ids.jwtA, org: ids.orgA, body: b });
const asB = (m, u, b) => raw(m, u, { token: ids.jwtB, org: ids.orgB, body: b });
const create = (uid, data) => app.entityService.create(uid, { data });
const sig = (s) => 'sha256=' + crypto.createHmac('sha256', APP_SECRET).update(s).digest('hex');
const hook = (payload, { signature } = {}) => {
  const s = JSON.stringify(payload);
  return raw('POST', '/connect-meta/webhook', { rawBody: s, headers: { 'X-Hub-Signature-256': signature === undefined ? sig(s) : signature } });
};
const dm = (object, pageId, userId, message, extra = {}) => ({ object, entry: [{ id: pageId, time: Date.now(), messaging: [{ sender: { id: userId }, recipient: { id: pageId }, timestamp: Date.now(), message, ...extra }] }] });
let midSeq = 0;
const mid = () => `m_${Date.now()}_${++midSeq}`;
const db = (uid) => app.db.query(uid);

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  const { addMember } = require('../../src/utils/saas-org');
  const appOf = async (slug, name) => {
    const [a] = await app.entityService.findMany('api::app.app', { filters: { slug }, limit: 1 });
    return a || create('api::app.app', { name, slug });
  };
  const connectApp = await appOf('connect', 'Connect');
  const crmApp = await appOf('crm', 'Grow');
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `meta-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    for (const a of [connectApp, crmApp]) await create('api::subscription.subscription', { organization: org.id, app: a.id, status: 'active', planCode: 'free', startDate: new Date() });
    const u = await app.plugin('users-permissions').service('user').add({ username: `meta${key}${Date.now()}`, email: `meta${key.toLowerCase()}@meta.test`, firstName: `Agent${key}`, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
});

after(async () => {
  console.log = realLog;
  graph.setTransport(null);
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('window rules: 24h standard, 7d human-agent, automated stops at 24h', () => {
  const now = new Date('2026-12-08T12:00:00Z');
  const ago = (h) => new Date(now.getTime() - h * 3600000);
  assert.equal(evaluateWindow({ lastInboundAt: null, now }).reason, 'no_inbound');
  const std = evaluateWindow({ lastInboundAt: ago(23), now });
  assert.deepEqual([std.open, std.mode, std.messagingType, std.tag], [true, 'standard', 'RESPONSE', null]);
  const human = evaluateWindow({ lastInboundAt: ago(30), now });
  assert.deepEqual([human.open, human.mode, human.tag], [true, 'human_agent', 'HUMAN_AGENT']);
  assert.equal(evaluateWindow({ lastInboundAt: ago(30), now, human: false }).open, false);
  assert.equal(evaluateWindow({ lastInboundAt: ago(24 * 7 + 1), now }).open, false);
});

test('connect: signed OAuth state, page selection, tokens stored encrypted, tenant scoped', async () => {
  assert.equal((await raw('POST', '/connect-meta/oauth/start')).status, 401);
  const st = await asA('POST', '/connect-meta/oauth/start', { redirectUri: 'https://connect.example.com/settings/channels' });
  assert.equal(st.status, 200);
  assert.match(st.body.data.url, /^https:\/\/mock\.facebook\.invalid\//);
  const state = st.body.data.state;

  assert.equal((await asA('POST', '/connect-meta/oauth/complete', { code: 'mock-abc', state: state + 'x' })).status, 400, 'tampered state');
  assert.equal((await asB('POST', '/connect-meta/oauth/complete', { code: 'mock-abc', state })).status, 400, 'state of another org');
  assert.equal((await asA('POST', '/connect-meta/oauth/complete', { code: 'bad', state })).status, 400, 'rejected code');

  const done = await asA('POST', '/connect-meta/oauth/complete', { code: 'mock-abc', state });
  assert.equal(done.status, 200);
  assert.equal(done.body.data.pages.length, 2);
  assert.doesNotMatch(JSON.stringify(done.body), /mock-page-token/, 'page tokens never reach the browser in clear');
  const selection = done.body.data.selection;

  assert.equal((await asB('POST', '/connect-meta/channels', { selection, pageId: 'page_1001' })).status, 400, 'selection of another org');
  assert.equal((await asA('POST', '/connect-meta/channels', { selection, pageId: 'page_1002', platforms: ['instagram'] })).status, 400, 'page without IG');
  assert.equal((await asA('POST', '/connect-meta/channels', { selection, pageId: 'nope' })).status, 400);

  const ok = await asA('POST', '/connect-meta/channels', { selection, pageId: 'page_1001' });
  assert.equal(ok.status, 201);
  assert.deepEqual(ok.body.data.map((c) => c.type).sort(), ['instagram', 'messenger']);
  assert.ok(ok.body.data.every((c) => c.provider === 'meta_graph' && c.credentials.configured));
  assert.doesNotMatch(JSON.stringify(ok.body), /mock-page-token-1001/);
  for (const c of ok.body.data) ids[c.type === 'instagram' ? 'igChannel' : 'msChannel'] = c.id;
  assert.ok(transport.calls.some((c) => c.op === 'subscribePage' && c.pageId === 'page_1001'));

  const row = await db('api::connect.channel').findOne({ where: { id: ids.igChannel } });
  assert.ok(row.credentialsEncrypted.startsWith('v1.'));
  assert.ok(!row.credentialsEncrypted.includes('mock-page-token'));
  assert.equal(require('../../src/utils/connect-crypto').decryptCredentials(row.credentialsEncrypted).accessToken, 'mock-page-token-1001');

  // reconnecting is idempotent; another org cannot claim the same page
  const again = await asA('POST', '/connect-meta/channels', { selection, pageId: 'page_1001' });
  assert.equal(again.status, 201);
  assert.equal((await db('api::connect.channel').findMany({ where: { organization: ids.orgA, provider: 'meta_graph' } })).length, 2);
  const stB = await asB('POST', '/connect-meta/oauth/start', {});
  const selB = (await asB('POST', '/connect-meta/oauth/complete', { code: 'mock-b', state: stB.body.data.state })).body.data.selection;
  assert.equal((await asB('POST', '/connect-meta/channels', { selection: selB, pageId: 'page_1001' })).status, 400, 'page already owned by org A');
  assert.equal((await asB('GET', '/channels')).body.data.length, 0);
});

test('webhook: GET handshake needs the verify token', async () => {
  const q = (t) => `/connect-meta/webhook?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(t)}&hub.challenge=12345`;
  const ok = await raw('GET', q(VERIFY));
  assert.equal(ok.status, 200);
  assert.equal(ok.text, '12345');
  assert.equal((await raw('GET', q('wrong'))).status, 403);
  assert.equal((await raw('GET', '/connect-meta/webhook')).status, 403);
});

test('webhook: signature is mandatory', async () => {
  const body = dm('page', 'page_1001', 'psid_sig', { mid: mid(), text: 'hi' });
  assert.equal((await hook(body, { signature: '' })).status, 401);
  assert.equal((await hook(body, { signature: 'sha256=' + '0'.repeat(64) })).status, 401);
  assert.equal((await hook(body, { signature: sig('{"other":1}') })).status, 401);
  assert.equal((await db('api::connect.conversation').count({ where: { externalContactId: 'psid_sig' } })), 0);
});

test('inbound Messenger + Instagram DMs land in the shared inbox with contacts', async () => {
  const events = [];
  const unsub = require('../../src/utils/connect-realtime').subscribe(ids.orgA, (e) => events.push(e));
  const m1 = mid();
  const r1 = await hook(dm('page', 'page_1001', 'psid_100', { mid: m1, text: 'Hello from Messenger' }));
  assert.equal(r1.status, 200);
  assert.equal(r1.body.messages, 1);
  const r2 = await hook(dm('instagram', 'ig_2001', 'igsid_200', { mid: mid(), text: 'Hello from IG' }));
  assert.equal(r2.body.messages, 1);
  unsub();
  assert.ok(events.some((e) => e.type === 'message.created'), 'realtime fan-out fired');

  const list = await asA('GET', '/conversations');
  const types = list.body.data.map((c) => c.channel.type).sort();
  assert.deepEqual(types, ['instagram', 'messenger']);
  const ms = list.body.data.find((c) => c.channel.type === 'messenger');
  assert.match(ms.contact.firstName, /Messenger/, 'profile name fetched from Graph');
  assert.equal(ms.externalContactId, 'psid_100');
  assert.equal(ms.unreadCount, 1);
  ids.msConv = ms.id;
  ids.igConv = list.body.data.find((c) => c.channel.type === 'instagram').id;
  assert.equal((await asB('GET', '/conversations')).body.data.length, 0, 'tenant isolation');

  // idempotent: same mid again is a duplicate, same person keeps one thread
  const dup = await hook(dm('page', 'page_1001', 'psid_100', { mid: m1, text: 'Hello from Messenger' }));
  assert.equal(dup.body.duplicates, 1);
  await hook(dm('page', 'page_1001', 'psid_100', { mid: mid(), text: 'second' }));
  const list2 = await asA('GET', '/conversations?channel=' + ids.msChannel);
  assert.equal(list2.body.data.length, 1);
  assert.equal(list2.body.data[0].unreadCount, 2);
  // profile lookup only for new people
  assert.equal(transport.calls.filter((c) => c.op === 'getProfile' && c.userId === 'psid_100').length, 1);
});

test('inbound: attachments, story reply / mention, echoes and unknown pages', async () => {
  const img = await hook(dm('instagram', 'ig_2001', 'igsid_200', { mid: mid(), attachments: [{ type: 'image', payload: { url: 'https://cdn.example.com/a.jpg' } }] }));
  assert.equal(img.body.messages, 1);
  const reply = await hook(dm('instagram', 'ig_2001', 'igsid_200', { mid: mid(), text: 'love it', reply_to: { story: { id: 'st1', url: 'https://cdn.example.com/s.jpg' } } }));
  const mention = await hook(dm('instagram', 'ig_2001', 'igsid_200', { mid: mid(), attachments: [{ type: 'story_mention', payload: { url: 'https://cdn.example.com/m.jpg' } }] }));
  assert.equal(reply.body.messages + mention.body.messages, 2);
  const msgs = (await asA('GET', `/conversations/${ids.igConv}/messages`)).body.data;
  const image = msgs.find((m) => m.media?.kind === 'image');
  assert.equal(image.type, 'media');
  assert.equal(image.media.url, 'https://cdn.example.com/a.jpg');
  assert.equal(msgs.find((m) => m.interactive?.kind === 'story_reply').body, 'love it');
  assert.equal(msgs.find((m) => m.interactive?.kind === 'story_mention').body, '[Story mention]');

  const echo = await hook(dm('page', 'page_1001', 'page_1001', { mid: mid(), text: 'sent from the Page inbox', is_echo: true }));
  assert.equal(echo.body.messages, 0);
  const unknown = await hook(dm('page', 'page_9999', 'psid_x', { mid: mid(), text: 'who am i' }));
  assert.equal(unknown.status, 200);
  assert.equal(unknown.body.messages, 0);
  assert.equal(await db('api::connect.conversation').count({ where: { externalContactId: 'psid_x' } }), 0);
});

test('outbound: text + image inside the 24h window go through Graph', async () => {
  transport.reset();
  const w = (await asA('GET', `/connect-meta/conversations/${ids.msConv}/window`)).body.data;
  assert.deepEqual([w.applicable, w.open, w.mode], [true, true, 'standard']);
  const sent = await asA('POST', `/conversations/${ids.msConv}/messages`, { type: 'text', body: 'Hi, how can we help?' });
  assert.equal(sent.status, 201);
  assert.equal(sent.body.data.status, 'sent');
  assert.match(sent.body.data.providerMessageId, /^mock_mid_/);
  const call = transport.calls.find((c) => c.op === 'sendMessage');
  assert.deepEqual([call.senderId, call.recipientId, call.messagingType, call.payload.text], ['page_1001', 'psid_100', 'RESPONSE', 'Hi, how can we help?']);
  ids.sentMid = sent.body.data.providerMessageId;

  const pic = await asA('POST', `/conversations/${ids.igConv}/messages`, { type: 'media', media: { kind: 'image', url: 'https://cdn.example.com/out.png' } });
  assert.equal(pic.status, 201);
  const call2 = transport.calls.filter((c) => c.op === 'sendMessage').pop();
  assert.deepEqual([call2.senderId, call2.recipientId, call2.payload.attachment.type, call2.payload.attachment.payload.url], ['ig_2001', 'igsid_200', 'image', 'https://cdn.example.com/out.png']);

  assert.equal((await asA('POST', `/conversations/${ids.msConv}/messages`, { type: 'media', media: { url: 'http://insecure.example.com/x.png' } })).status, 400);
  assert.equal((await asA('POST', `/conversations/${ids.msConv}/messages`, { type: 'interactive', interactive: { buttons: [] } })).status, 400);
  assert.doesNotMatch(JSON.stringify(transport.calls), /mock-page-token-1001/, 'transport log keeps only a token hint');
});

test('outbound: window enforcement (human-agent tag after 24h, closed after 7 days, no inbound)', async () => {
  const setInboundAge = async (convId, hours) => {
    const rows = await db('api::connect.message').findMany({ where: { conversation: convId, direction: 'inbound' } });
    for (const m of rows) await db('api::connect.message').update({ where: { id: m.id }, data: { sentAt: new Date(Date.now() - hours * 3600000) } });
  };
  await setInboundAge(ids.msConv, 30);
  transport.reset();
  const human = await asA('POST', `/conversations/${ids.msConv}/messages`, { type: 'text', body: 'Following up' });
  assert.equal(human.status, 201);
  const c = transport.calls.find((x) => x.op === 'sendMessage');
  assert.deepEqual([c.messagingType, c.tag], ['MESSAGE_TAG', 'HUMAN_AGENT']);
  const w = (await asA('GET', `/connect-meta/conversations/${ids.msConv}/window`)).body.data;
  assert.deepEqual([w.open, w.mode, w.automatedOpen], [true, 'human_agent', false]);

  // AI / system replies never use the human-agent tag
  const ai = await require('../../src/utils/connect-inbox').queueOutboundMessage({
    orgId: ids.orgA, conversation: await require('../../src/utils/connect-inbox').loadConversation(ids.orgA, ids.msConv), userId: null, message: { type: 'text', body: 'bot', sender: 'ai' },
  }).then(() => null, (e) => e);
  assert.equal(ai.status, 400);
  assert.equal(ai.code, 'MESSAGING_WINDOW_CLOSED');

  await setInboundAge(ids.msConv, 24 * 8);
  const closed = await asA('POST', `/conversations/${ids.msConv}/messages`, { type: 'text', body: 'too late' });
  assert.equal(closed.status, 400);
  assert.match(closed.body.error.message, /window/i);
  assert.equal(closed.body.error.details?.code, 'MESSAGING_WINDOW_CLOSED');
  assert.equal(await db('api::connect.message').count({ where: { conversation: ids.msConv, body: 'too late' } }), 0, 'nothing is queued when the window is closed');
  assert.equal((await asA('GET', `/connect-meta/conversations/${ids.msConv}/window`)).body.data.open, false);

  // a fresh inbound message reopens it
  await hook(dm('page', 'page_1001', 'psid_100', { mid: mid(), text: 'still there?' }));
  assert.equal((await asA('POST', `/conversations/${ids.msConv}/messages`, { type: 'text', body: 'yes' })).status, 201);

  // a thread that never received a message cannot be started
  const contact = await create('api::contact.contact', { firstName: 'Cold', lastName: 'Lead', organization: ids.orgA });
  const conv = await db('api::connect.conversation').create({ data: { organization: ids.orgA, channel: ids.msChannel, contact: contact.id, status: 'open', externalContactId: 'psid_cold', tags: [] } });
  const cold = await asA('POST', `/conversations/${conv.id}/messages`, { type: 'text', body: 'hello?' });
  assert.equal(cold.status, 400);
  assert.match(cold.body.error.message, /not messaged you yet/);
});

test('outbound: Graph failure is recorded on the message, token never leaks', async () => {
  const contact = await create('api::contact.contact', { firstName: 'Gone', lastName: 'User', organization: ids.orgA });
  const conv = await db('api::connect.conversation').create({ data: { organization: ids.orgA, channel: ids.msChannel, contact: contact.id, status: 'open', externalContactId: 'fail_user', tags: [] } });
  await db('api::connect.message').create({ data: { organization: ids.orgA, conversation: conv.id, channel: ids.msChannel, direction: 'inbound', type: 'text', body: 'hi', status: 'delivered', sentAt: new Date() } });
  const r = await asA('POST', `/conversations/${conv.id}/messages`, { type: 'text', body: 'will fail' });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.status, 'failed');
  assert.match(r.body.data.errorMessage, /not available/);
  assert.doesNotMatch(JSON.stringify(r.body), /mock-page-token/);
});

test('delivery + read receipts update outbound message status', async () => {
  const del = await hook({ object: 'page', entry: [{ id: 'page_1001', messaging: [{ sender: { id: 'psid_100' }, recipient: { id: 'page_1001' }, delivery: { mids: [ids.sentMid], watermark: Date.now() } }] }] });
  assert.equal(del.body.statuses, 1);
  let m = await db('api::connect.message').findOne({ where: { providerMessageId: ids.sentMid } });
  assert.equal(m.status, 'delivered');
  const read = await hook({ object: 'page', entry: [{ id: 'page_1001', messaging: [{ sender: { id: 'psid_100' }, recipient: { id: 'page_1001' }, read: { watermark: Date.now() + 1000 } }] }] });
  assert.ok(read.body.statuses >= 1);
  m = await db('api::connect.message').findOne({ where: { providerMessageId: ids.sentMid } });
  assert.equal(m.status, 'read');
  // an out-of-order delivery receipt must not downgrade
  await hook({ object: 'page', entry: [{ id: 'page_1001', messaging: [{ sender: { id: 'psid_100' }, delivery: { mids: [ids.sentMid] } }] }] });
  assert.equal((await db('api::connect.message').findOne({ where: { providerMessageId: ids.sentMid } })).status, 'read');
});

test('consent: STOP on Instagram opts out and blocks later sends (C3 logic reused)', async () => {
  await hook(dm('instagram', 'ig_2001', 'igsid_200', { mid: mid(), text: 'STOP' }));
  const r = await asA('POST', `/conversations/${ids.igConv}/messages`, { type: 'text', body: 'ping' });
  assert.equal(r.status, 403);
  const contact = (await asA('GET', `/conversations/${ids.igConv}`)).body.data.contact;
  const c = await asA('GET', `/connect-consent/contacts/${contact.id}`);
  assert.equal(c.body.data.consent.find((x) => x.channelType === 'instagram').status, 'opted_out');
  await hook(dm('instagram', 'ig_2001', 'igsid_200', { mid: mid(), text: 'start' }));
  assert.equal((await asA('POST', `/conversations/${ids.igConv}/messages`, { type: 'text', body: 'welcome back' })).status, 201);
});

test('contact merge: an IG identity can be re-pointed to an existing Grow contact', async () => {
  const existing = await create('api::contact.contact', { firstName: 'Meera', lastName: 'Iyer', email: 'meera@example.com', organization: ids.orgA });
  const r = await asA('POST', '/connect-meta/merge', { kind: 'instagram', value: 'igsid_200', contactId: existing.id });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.conversations, 1);
  assert.equal((await asA('GET', `/conversations/${ids.igConv}`)).body.data.contact.id, existing.id);
  await hook(dm('instagram', 'ig_2001', 'igsid_200', { mid: mid(), text: 'after merge' }));
  assert.equal((await asA('GET', '/conversations?channel=' + ids.igChannel)).body.data.length, 1, 'still one thread, on the merged contact');
  assert.equal((await asB('POST', '/connect-meta/merge', { kind: 'instagram', value: 'igsid_200', contactId: existing.id })).status, 404, 'other org cannot touch it');
});

test('webhook is not available without app secret; status endpoint reports mock mode', async () => {
  const st = await asA('GET', '/connect-meta/status');
  assert.deepEqual([st.body.data.mode, st.body.data.webhookConfigured], ['mock', true]);
  const keep = process.env.META_APP_SECRET;
  process.env.META_APP_SECRET = '';
  const r = await hook(dm('page', 'page_1001', 'psid_100', { mid: mid(), text: 'x' }));
  process.env.META_APP_SECRET = keep;
  assert.equal(r.status, 503);
});
