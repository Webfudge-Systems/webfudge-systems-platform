'use strict';

/**
 * Connect C12: Email + SMS channels in the shared inbox. Real Strapi on a throwaway SQLite DB, MOCK transports and fake
 * provider adapters only: nothing here reaches Google, Microsoft, Resend or Gupshup.
 *   npm run test:connect-email-sms   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-email-sms-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  AI_PROVIDER: 'mock', AI_EMBEDDINGS_PROVIDER: 'hash', SMS_TRANSPORT: 'mock', GUPSHUP_TRANSPORT: 'mock', PUBLIC_URL: 'https://api.example.test', CONNECT_APP_URL: 'https://connect.example.test',
});
delete process.env.REDIS_URL;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.GOOGLE_CLIENT_SECRET;
delete process.env.EMAIL_OUTBOUND_MODE;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};
const mailT = require('../../src/utils/connect-email/transport');
const smsG = require('../../src/utils/connect-sms/gupshup-sms');
const providersReg = require('../../src/utils/email-sync/providers');
const mail = () => require('../../src/utils/connect-email');
const smsMod = () => require('../../src/utils/connect-sms');
const mailTransport = mailT.createMockTransport();
const smsTransport = smsG.createMockTransport();
mailT.setTransport(mailTransport);
smsG.setTransport(smsTransport);

async function api(method, url, { token, body, org, headers = {}, rawBody, redirect } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method, redirect,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}), ...headers },
    body: rawBody ?? (body ? JSON.stringify(body) : undefined),
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json, location: res.headers.get('location') };
}
const asA = (m, u, b) => api(m, u, { token: ids.jwtA, org: ids.orgA, body: b });
const asB = (m, u, b) => api(m, u, { token: ids.jwtB, org: ids.orgB, body: b });
const create = (uid, data) => app.entityService.create(uid, { data });
const db = (uid) => app.db.query(uid);
const CH = 'api::connect.channel';
const MSG = 'api::connect.message';
const CONV = 'api::connect.conversation';
async function waitFor(fn, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 40));
  }
}
const sentMsg = (id, status = 'sent') => waitFor(async () => { const m = await db(MSG).findOne({ where: { id } }); return m.status === status && m; });

let n = 0;
const inboundMail = (over = {}) => ({ from: 'Asha Rao <asha@customer.test>', to: 'support@acme.test', subject: 'Order 12 not delivered', text: 'Hi, where is my order?', messageId: `<in-${++n}-${Date.now()}@customer.test>`, ...over });
const postMail = (payload, { channel = ids.fwdA, secret = ids.fwdSecret } = {}) => api('POST', `/connect-email/inbound/${channel}/${secret}`, { body: payload });
const sms = (params, { channel = ids.smsA, secret = ids.smsSecret, method = 'POST' } = {}) =>
  method === 'GET' ? api('GET', `/connect-sms/webhook/${channel}/${secret}?${new URLSearchParams(params)}`) : api('POST', `/connect-sms/webhook/${channel}/${secret}`, { body: params });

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
  const apps = [await appOf('connect', 'Connect'), await appOf('crm', 'Grow')];
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `es-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    for (const a of apps) await create('api::subscription.subscription', { organization: org.id, app: a.id, status: 'active', planCode: 'free', startDate: new Date() });
    const u = await app.plugin('users-permissions').service('user').add({ username: `es${key}${Date.now()}`, email: `es${key.toLowerCase()}@es.test`, firstName: `Agent${key}`, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`user${key}`] = u.id;
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
});

after(async () => {
  console.log = realLog;
  mailT.setTransport(null);
  smsG.setTransport(null);
  providersReg.setAdapter('google', null);
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

// ================================ EMAIL: forwarding address ================================
test('email: connect a forwarding address (Admin only), secret shown once and stored encrypted', async () => {
  assert.equal((await api('POST', '/connect-email/forwarding', { body: { address: 'support@acme.test' } })).status, 401);
  assert.equal((await asA('POST', '/connect-email/forwarding', { address: 'nonsense' })).status, 400);
  const r = await asA('POST', '/connect-email/forwarding', { address: 'support@acme.test', name: 'Support inbox', fromName: 'Acme Support' });
  assert.equal(r.status, 201);
  const m = r.body.data.inboundUrl.match(/^https:\/\/api\.example\.test\/api\/connect-email\/inbound\/(\d+)\/([\w-]+)$/);
  assert.ok(m, 'public URL with channel id and secret');
  ids.fwdA = Number(m[1]);
  ids.fwdSecret = m[2];
  assert.equal(r.body.data.channel.address, 'support@acme.test');
  assert.doesNotMatch(JSON.stringify(r.body.data.channel), new RegExp(ids.fwdSecret), 'the channel view never carries the secret');
  const row = await db(CH).findOne({ where: { id: ids.fwdA } });
  assert.ok(row.credentialsEncrypted.startsWith('v1.') && !row.credentialsEncrypted.includes(ids.fwdSecret));
  assert.equal((await asA('POST', '/connect-email/forwarding', { address: 'support@acme.test' })).status, 400, 'duplicate in the same org');
  assert.equal((await asB('POST', '/connect-email/forwarding', { address: 'support@acme.test' })).status, 400, 'an address belongs to one org');
  const b = await asB('POST', '/connect-email/forwarding', { address: 'help@beta.test' });
  assert.equal(b.status, 201);
  ids.fwdB = Number(b.body.data.inboundUrl.split('/').slice(-2)[0]);
  assert.deepEqual((await asA('GET', '/connect-email/channels')).body.data.map((c) => c.address), ['support@acme.test'], 'tenant scoped list');
  const st = (await asA('GET', '/connect-email/status')).body.data;
  assert.equal(st.outbound.mode, 'mock');
  assert.equal(st.providers.google.configured, false);
  assert.ok(st.providers.google.missing.includes('GOOGLE_CLIENT_ID'));
});

test('email inbound: wrong secret / channel / method answer 404; a good mail becomes a conversation linked to a Contact', async () => {
  assert.equal((await postMail(inboundMail(), { secret: 'nope' })).status, 404);
  assert.equal((await postMail(inboundMail(), { channel: ids.fwdB })).status, 404, "A's secret on B's channel");
  assert.equal((await postMail(inboundMail(), { channel: 99999 })).status, 404);
  assert.equal((await postMail({ subject: 'no sender' })).status, 400);

  const first = inboundMail();
  const r = await postMail(first);
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.duplicate, r.body.threaded], [false, false]);
  ids.convMail = r.body.conversationId;
  const conv = await db(CONV).findOne({ where: { id: ids.convMail }, populate: { contact: true, channel: true } });
  assert.equal(conv.channel.type, 'email');
  assert.equal(conv.externalContactId, 'asha@customer.test');
  assert.equal(conv.contact.email, 'asha@customer.test');
  assert.equal(conv.contact.firstName, 'Asha');
  assert.equal(conv.metadata.email.subject, 'Order 12 not delivered');
  assert.equal(conv.organization, undefined);
  const msg = await db(MSG).findOne({ where: { conversation: ids.convMail } });
  assert.equal(msg.providerMessageId, first.messageId.slice(1, -1));
  assert.equal(msg.email.subject, 'Order 12 not delivered');
  ids.firstMid = msg.providerMessageId;

  const dup = await postMail(first);
  assert.equal(dup.body.duplicate, true, 'redelivery is idempotent');
  assert.equal(await db(MSG).count({ where: { conversation: ids.convMail } }), 1);

  const list = await asA('GET', '/conversations');
  const item = list.body.data.find((c) => c.id === ids.convMail);
  assert.equal(item.channel.type, 'email');
  assert.equal(item.subject, 'Order 12 not delivered');
  assert.equal(item.serviceWindow.required, false, 'no 24h window on e-mail');
  assert.equal((await asB('GET', `/conversations/${ids.convMail}`)).status, 404, 'org B cannot read it');
});

test('email threading: In-Reply-To / References, subject fallback, new subject = new thread, quotes trimmed, auto-mail ignored', async () => {
  const reply = await postMail(inboundMail({ subject: 'Re: Order 12 not delivered', inReplyTo: `<${ids.firstMid}>`, text: 'Any update?\n\nOn Mon, 1 Dec 2026, Support wrote:\n> We are checking' }));
  assert.deepEqual([reply.body.conversationId, reply.body.threaded], [ids.convMail, true]);
  const body = (await db(MSG).findMany({ where: { conversation: ids.convMail }, orderBy: { id: 'desc' }, limit: 1 }))[0].body;
  assert.equal(body, 'Any update?', 'quoted history is not stored');

  const viaRefs = await postMail(inboundMail({ subject: 'Different words', references: `<unknown@x> <${ids.firstMid}>`, text: 'Still waiting' }));
  assert.equal(viaRefs.body.conversationId, ids.convMail, 'References header alone threads it');

  const bySubject = await postMail(inboundMail({ subject: 'RE: order 12 not delivered', text: 'Client dropped the headers' }));
  assert.equal(bySubject.body.conversationId, ids.convMail, 'normalized subject fallback for the same sender');
  const other = await postMail(inboundMail({ from: 'someone@else.test', subject: 'Re: Order 12 not delivered', text: 'different person, same subject' }));
  assert.notEqual(other.body.conversationId, ids.convMail, 'never thread across senders');

  const fresh = await postMail(inboundMail({ subject: 'Invoice question', text: 'New topic' }));
  assert.notEqual(fresh.body.conversationId, ids.convMail, 'a new subject opens a new conversation even for the same contact');
  ids.convInvoice = fresh.body.conversationId;
  const c1 = await db(CONV).findOne({ where: { id: ids.convMail }, populate: { contact: true } });
  const c2 = await db(CONV).findOne({ where: { id: ids.convInvoice }, populate: { contact: true } });
  assert.equal(c1.contact.id, c2.contact.id, 'both threads belong to the one unified Contact');

  const auto = await postMail(inboundMail({ subject: 'Out of office', headers: { 'Auto-Submitted': 'auto-replied' } }));
  assert.equal(auto.body.ignored, 'auto');
  const self = await postMail(inboundMail({ from: 'support@acme.test', subject: 'loop' }));
  assert.equal(self.body.ignored, 'self');

  await db(CONV).update({ where: { id: ids.convInvoice }, data: { status: 'resolved' } });
  const reopened = await postMail(inboundMail({ subject: 'Re: Invoice question', inReplyTo: `<${(await db(MSG).findOne({ where: { conversation: ids.convInvoice } })).providerMessageId}>`, text: 'one more thing' }));
  assert.equal(reopened.body.conversationId, ids.convInvoice);
  assert.equal((await db(CONV).findOne({ where: { id: ids.convInvoice } })).status, 'open', 'a reply reopens a resolved thread');
});

test('email outbound: reply from the inbox goes through the transport with Re: subject and thread headers', async () => {
  mailTransport.reset();
  const r = await asA('POST', `/conversations/${ids.convMail}/messages`, { type: 'text', body: 'Hi Asha, it ships tomorrow.' });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.status, 'queued');
  const msg = await sentMsg(r.body.data.id);
  assert.equal(mailTransport.calls.length, 1);
  const c = mailTransport.calls[0];
  assert.deepEqual([c.from, c.to, c.subject], ['support@acme.test', ['asha@customer.test'], 'Re: Order 12 not delivered']);
  assert.match(c.html, /ships tomorrow/);
  assert.ok(c.inReplyTo && c.references.includes(`<${c.inReplyTo}>`), 'In-Reply-To is the latest message and is part of References');
  assert.equal(msg.providerMessageId, c.messageId);
  assert.equal(msg.email.subject, 'Re: Order 12 not delivered');
  assert.equal(c.fromName, 'Acme Support');

  // the customer answers our mail: threads by OUR message id
  const back = await postMail(inboundMail({ subject: 'Re: Re: Order 12 not delivered', inReplyTo: `<${c.messageId}>`, text: 'Thanks!' }));
  assert.deepEqual([back.body.conversationId, back.body.threaded], [ids.convMail, true]);

  assert.equal((await asA('POST', `/conversations/${ids.convMail}/messages`, { type: 'template', template: { id: 'x', name: 'x', category: 'utility', params: [] } })).status, 422, 'no templates on e-mail');
  assert.equal((await asB('POST', `/conversations/${ids.convMail}/messages`, { type: 'text', body: 'hijack' })).status, 404);
});

test('email outbound: transient failure retries later, permanent failure is recorded, nothing is sent twice', async () => {
  mailTransport.reset();
  const conv = await postMail(inboundMail({ from: 'flaky@customer.test', subject: 'Retry me' }));
  const r = await asA('POST', `/conversations/${conv.body.conversationId}/messages`, { type: 'text', body: 'Reply' });
  await waitFor(async () => (await db(MSG).findOne({ where: { id: r.body.data.id } })).attempts === 1);
  let m = await db(MSG).findOne({ where: { id: r.body.data.id } });
  assert.equal(m.status, 'queued');
  assert.ok(m.nextRetryAt, 'backoff scheduled');
  assert.equal(await mail().retryDue({ now: new Date() }), 0, 'not due yet');
  assert.ok(await mail().retryDue({ now: new Date(Date.now() + 120e3) }) >= 1);
  m = await sentMsg(r.body.data.id);
  assert.equal(mailTransport.calls.filter((x) => x.to[0] === 'flaky@customer.test').length, 2);
  await mail().dispatch({ orgId: ids.orgA, messageId: m.id });
  assert.equal(mailTransport.calls.filter((x) => x.to[0] === 'flaky@customer.test').length, 2, 'dispatching a sent message again is a no-op');

  const bad = await postMail(inboundMail({ from: 'bounce@customer.test', subject: 'Bounce' }));
  const r2 = await asA('POST', `/conversations/${bad.body.conversationId}/messages`, { type: 'text', body: 'Reply' });
  const failed = await sentMsg(r2.body.data.id, 'failed');
  assert.match(failed.errorMessage, /Mailbox unavailable/);
});

test('email consent: an unsubscribe reply opts the contact out and the inbox cannot mail them (C20)', async () => {
  const r = await postMail(inboundMail({ from: 'stop@customer.test', subject: 'Unsubscribe', text: 'unsubscribe' }));
  const out = await asA('POST', `/conversations/${r.body.conversationId}/messages`, { type: 'text', body: 'Sorry to see you go' });
  assert.equal(out.status, 403);
});

test('email forwarding: the secret can be rotated; the old URL stops working', async () => {
  assert.equal((await asB('POST', `/connect-email/channels/${ids.fwdA}/rotate-secret`)).status, 404, "not B's channel");
  const r = await asA('POST', `/connect-email/channels/${ids.fwdA}/rotate-secret`);
  assert.equal(r.status, 200);
  const next = r.body.data.inboundUrl.split('/').pop();
  assert.notEqual(next, ids.fwdSecret);
  assert.equal((await postMail(inboundMail())).status, 404, 'the old URL is dead');
  ids.fwdSecret = next;
  assert.equal((await postMail(inboundMail())).status, 200, 'the new URL works');
});

// ================================ EMAIL: shared mailbox (Gmail / Outlook through G9 adapters) ================================
function fakeAdapter(overrides = {}) {
  const a = {
    provider: 'google', sent: [], listed: [], refreshed: 0, queue: [],
    authUrl: ({ state }) => `https://accounts.example.invalid/auth?state=${encodeURIComponent(state)}`,
    async exchangeCode({ code }) {
      if (code !== 'good-code') throw new providersReg.ProviderError('bad code', { status: 400 });
      return { accessToken: 'AT-1', refreshToken: 'RT-SECRET-1', expiresAt: new Date(Date.now() + 3600e3).toISOString(), email: 'shared@acme.test' };
    },
    async refresh({ refreshToken }) { a.refreshed += 1; return { accessToken: `AT-r${a.refreshed}`, refreshToken, expiresAt: new Date(Date.now() + 3600e3).toISOString() }; },
    async listNew(args) { a.listed.push(args); const q = a.queue; a.queue = []; return { messages: q, cursor: String(1000 + a.listed.length) }; },
    async send(args) { a.sent.push(args); return { providerMessageId: `gm-${a.sent.length}`, rfcMessageId: `<sent-${a.sent.length}@acme.test>`, threadId: 'thread-9' }; },
    ...overrides,
  };
  return a;
}
const gmailMsg = (over = {}) => ({ providerMessageId: `gm-in-${++n}`, rfcMessageId: `<mb-${n}@customer.test>`, threadId: 'thread-9', from: 'priya@customer.test', to: ['shared@acme.test'], cc: [], subject: 'Pricing question', snippet: 'snip', bodyText: 'What does the Business plan cost?', sentAt: new Date().toISOString(), inReplyTo: null, references: null, auto: false, ...over });

test('mailbox connect: OAuth start needs server config (503 names the missing env vars, never values), callback creates the channel', async () => {
  const off = await asA('POST', '/connect-email/oauth/start', { provider: 'google' });
  assert.equal(off.status, 503);
  assert.ok(off.body.error.details.missing.includes('GOOGLE_CLIENT_ID'));
  assert.equal((await asA('POST', '/connect-email/oauth/start', { provider: 'yahoo' })).status, 400);
  assert.equal((await api('POST', '/connect-email/oauth/start', { body: { provider: 'google' } })).status, 401);

  process.env.GOOGLE_CLIENT_ID = 'cid';
  process.env.GOOGLE_CLIENT_SECRET = 'csecret';
  const adapter = fakeAdapter();
  providersReg.setAdapter('google', adapter);
  const start = await asA('POST', '/connect-email/oauth/start', { provider: 'google' });
  assert.equal(start.status, 200);
  const state = new URL(start.body.data.url).searchParams.get('state');
  const cb = (s, code = 'good-code') => api('GET', `/crm-email/oauth/callback/google?code=${code}&state=${encodeURIComponent(s)}`, { redirect: 'manual' });

  assert.match((await cb(state + 'x')).location, /email=expired/, 'tampered state');
  assert.match((await cb(state, 'bad')).location, /email=exchange_failed/);
  const ok = await cb(state);
  assert.equal(ok.status, 302);
  assert.equal(ok.location, 'https://connect.example.test/settings/email-sms?email=connected');
  const ch = await db(CH).findOne({ where: { organization: ids.orgA, type: 'email', provider: 'google' } });
  ids.mailboxA = ch.id;
  assert.equal(ch.externalId, 'shared@acme.test');
  assert.ok(ch.credentialsEncrypted.startsWith('v1.') && !ch.credentialsEncrypted.includes('RT-SECRET-1'));
  assert.equal(require('../../src/utils/connect-crypto').decryptCredentials(ch.credentialsEncrypted).refreshToken, 'RT-SECRET-1');
  assert.doesNotMatch(JSON.stringify((await asA('GET', '/connect-email/channels')).body), /RT-SECRET|AT-1/);

  // a member who is not an admin of the state's org cannot complete a connection
  const stB = new URL((await asB('POST', '/connect-email/oauth/start', { provider: 'google' })).body.data.url).searchParams.get('state');
  assert.match((await cb(stB)).location, /email=conflict/, 'a mailbox belongs to one organization');
});

test('mailbox sync: inbound mail becomes threaded conversations; own, auto and duplicate mail is skipped; cursor advances', async () => {
  const adapter = fakeAdapter();
  providersReg.setAdapter('google', adapter);
  const first = gmailMsg();
  adapter.queue = [first, gmailMsg({ from: 'shared@acme.test', to: ['x@y.test'], subject: 'sent by us' }), gmailMsg({ subject: 'Auto', auto: true }), first];
  assert.equal((await asB('POST', `/connect-email/channels/${ids.mailboxA}/sync`)).status, 404, "org B cannot sync A's mailbox");
  const r = await asA('POST', `/connect-email/channels/${ids.mailboxA}/sync`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data, { stored: 1, duplicates: 1, ignored: 2, errors: 0 });
  assert.equal(adapter.listed[0].withBody, true);
  const conv = await db(CONV).findOne({ where: { organization: ids.orgA, externalContactId: 'priya@customer.test' }, populate: { contact: true, channel: true } });
  assert.equal(conv.channel.provider, 'google');
  assert.equal(conv.contact.email, 'priya@customer.test');
  ids.convBox = conv.id;
  const ch = await db(CH).findOne({ where: { id: ids.mailboxA } });
  assert.equal(ch.config.syncCursor, '1001');

  adapter.queue = [gmailMsg({ subject: 'Re: Pricing question', inReplyTo: first.rfcMessageId, bodyText: 'And the Pro plan?' })];
  await asA('POST', `/connect-email/channels/${ids.mailboxA}/sync`);
  assert.equal(await db(MSG).count({ where: { conversation: ids.convBox } }), 2, 'the follow-up joined the same thread');
  assert.equal(adapter.listed[1].cursor, '1001', 'the next poll starts from the saved cursor');
});

test('mailbox outbound: reply is sent from the shared mailbox with thread headers; expired token is refreshed and re-encrypted', async () => {
  const adapter = fakeAdapter();
  providersReg.setAdapter('google', adapter);
  const { decryptCredentials, encryptCredentials } = require('../../src/utils/connect-crypto');
  const ch = await db(CH).findOne({ where: { id: ids.mailboxA } });
  await db(CH).update({ where: { id: ch.id }, data: { credentialsEncrypted: encryptCredentials({ ...decryptCredentials(ch.credentialsEncrypted), expiresAt: new Date(Date.now() - 1000).toISOString() }) } });

  const r = await asA('POST', `/conversations/${ids.convBox}/messages`, { type: 'text', body: 'The Business plan is Rs 999 per seat.' });
  assert.equal(r.status, 201);
  const msg = await sentMsg(r.body.data.id);
  assert.equal(adapter.refreshed, 1);
  assert.equal(adapter.sent.length, 1);
  const s = adapter.sent[0];
  assert.deepEqual([s.accountEmail, s.to, s.subject, s.accessToken, s.threadId], ['shared@acme.test', ['priya@customer.test'], 'Re: Pricing question', 'AT-r1', 'thread-9']);
  assert.match(s.inReplyTo, /^<mb-\d+@customer\.test>$/);
  assert.ok(s.references.includes(s.inReplyTo));
  assert.equal(msg.providerMessageId, 'sent-1@acme.test');
  assert.equal(decryptCredentials((await db(CH).findOne({ where: { id: ids.mailboxA } })).credentialsEncrypted).accessToken, 'AT-r1');

  // the customer replies to the message we sent: it threads by our own Message-ID
  const adapter2 = fakeAdapter();
  providersReg.setAdapter('google', adapter2);
  adapter2.queue = [gmailMsg({ subject: 'Re: Pricing question', inReplyTo: '<sent-1@acme.test>', bodyText: 'Great, thanks' })];
  await asA('POST', `/connect-email/channels/${ids.mailboxA}/sync`);
  assert.equal(await db(MSG).count({ where: { conversation: ids.convBox } }), 4);
});

test('mailbox auth failure marks the channel for reconnect, answers 409 and keeps the error message free of tokens', async () => {
  providersReg.setAdapter('google', fakeAdapter({ async listNew() { throw new providersReg.ProviderError('invalid_grant', { status: 400, authError: true }); } }));
  const r = await asA('POST', `/connect-email/channels/${ids.mailboxA}/sync`);
  assert.equal(r.status, 409);
  const ch = await db(CH).findOne({ where: { id: ids.mailboxA } });
  assert.equal(ch.status, 'error');
  assert.match(ch.config.lastError, /Reconnect/);
  assert.equal((await asA('GET', '/connect-email/channels')).body.data.find((c) => c.id === ids.mailboxA).status, 'error');
  assert.equal((await mail().syncAll()).failed, 0, 'syncAll skips channels that are in error');
});

// ================================ SMS (Gupshup, DLT) ================================
test('sms: connect a Gupshup SMS channel (Admin only); password never returned or stored in clear; webhook secret shown once', async () => {
  assert.equal((await api('POST', '/connect-sms/channels', { body: {} })).status, 401);
  assert.equal((await asA('POST', '/connect-sms/channels', { userId: 'u1' })).status, 400, 'password + sender required');
  const r = await asA('POST', '/connect-sms/channels', { name: 'Acme SMS', userId: '2000123456', password: 'sms-pass-SECRET', senderId: 'ACMEIN', principalEntityId: '1101234567890123456' });
  assert.equal(r.status, 201);
  const m = r.body.data.webhookUrl.match(/^https:\/\/api\.example\.test\/api\/connect-sms\/webhook\/(\d+)\/([\w-]+)$/);
  assert.ok(m);
  ids.smsA = Number(m[1]);
  ids.smsSecret = m[2];
  assert.doesNotMatch(JSON.stringify(r.body.data.channel), /SECRET|sms-pass/);
  const row = await db(CH).findOne({ where: { id: ids.smsA } });
  assert.ok(!row.credentialsEncrypted.includes('sms-pass-SECRET'));
  assert.doesNotMatch(JSON.stringify(row.credentialsMeta), /sms-pass-SECRET|1101234567890123456/);
  assert.equal((await asB('POST', '/connect-sms/channels', { userId: 'u', password: 'p', senderId: 'ACMEIN' })).status, 400, 'a sender id belongs to one org');
  const b = await asB('POST', '/connect-sms/channels', { userId: 'u', password: 'p', senderId: 'BETAIN' });
  ids.smsB = Number(b.body.data.webhookUrl.split('/').slice(-2)[0]);
  assert.deepEqual((await asA('GET', '/connect-sms/channels')).body.data.map((c) => c.senderId), ['ACMEIN']);
  assert.equal((await asA('GET', '/connect-sms/status')).body.data.mode, 'mock');
});

test('sms DLT templates: validation, listing, tenant scoping, removal', async () => {
  const add = (b, who = asA, id = ids.smsA) => who('POST', `/connect-sms/channels/${id}/templates`, b);
  assert.equal((await add({ id: '1', body: 'x', category: 'utility' })).status, 400, 'bad id');
  assert.equal((await add({ id: '1107161111111', body: '', category: 'utility' })).status, 400, 'empty body');
  assert.equal((await add({ id: '1107161111111', body: 'x', category: 'spam' })).status, 400, 'bad category');
  assert.equal((await add({ id: '1107161111111', name: 'Order update', body: 'Hi {#var#}, order {#var#} ships on {#var#}.', category: 'utility' })).status, 201);
  assert.equal((await add({ id: '1107162222222', name: 'Big sale', body: 'Sale! {#var#} off. Reply STOP to opt out.', category: 'marketing' })).status, 201);
  assert.equal((await add({ id: '1107163333333', name: 'OTP', body: 'Your OTP is {#var#}', category: 'authentication' })).status, 201);
  assert.equal((await asA('GET', `/connect-sms/channels/${ids.smsA}/templates`)).body.data.length, 3);
  assert.equal((await add({ id: '1107161111111', body: 'x', category: 'utility' }, asB)).status, 404, "org B cannot touch A's channel");
  assert.equal((await asB('GET', `/connect-sms/channels/${ids.smsA}/templates`)).status, 404);
  assert.equal((await asA('DELETE', `/connect-sms/channels/${ids.smsA}/templates/1107163333333`)).status, 200);
  assert.equal((await asA('GET', `/connect-sms/channels/${ids.smsA}/templates`)).body.data.length, 2);
  assert.equal(smsMod().renderTemplate('Hi {#var#}, {#var#}', ['A', 'B']), 'Hi A, B');
});

test('sms inbound: wrong secret 404; a text from a phone becomes a conversation on the unified Contact; GET callbacks work; redelivery is idempotent', async () => {
  assert.equal((await sms({ mobile: '919812345678', message: 'hi' }, { secret: 'nope' })).status, 404);
  assert.equal((await sms({ mobile: '919812345678', message: 'hi' }, { channel: ids.smsB })).status, 404, "A's secret on B's channel");
  const r = await sms({ mobile: '919812345678', message: 'Where is my order?', externalId: 'mo-1' });
  assert.equal(r.status, 200);
  assert.equal(r.body.duplicate, false);
  assert.equal((await sms({ mobile: '919812345678', message: 'Where is my order?', externalId: 'mo-1' })).body.duplicate, true);
  const conv = await db(CONV).findOne({ where: { organization: ids.orgA, externalContactId: '+919812345678' }, populate: { contact: true, channel: true } });
  ids.convSms = conv.id;
  assert.equal(conv.channel.type, 'sms');
  assert.equal(conv.contact.phone, '+919812345678');
  const via = await sms({ mobile: '919812345678', message: 'Second text', externalId: 'mo-2' }, { method: 'GET' });
  assert.equal(via.status, 200);
  assert.equal(await db(MSG).count({ where: { conversation: ids.convSms } }), 2);
  assert.equal((await sms({ mobile: 'abc', message: 'x' })).body.ignored, 'bad_sender');
  assert.equal((await sms({ hello: 'world' })).body.ignored, 'unrecognised');

  // the same person on WhatsApp and SMS is ONE contact
  const wa = await smsMod().handleWebhook({ channelId: ids.smsA, secret: ids.smsSecret, params: { mobile: '+91 98123 45678', message: 'Formatting differs', externalId: 'mo-3' } });
  assert.equal(wa.status, 200);
  assert.equal(await db('api::contact.contact').count({ where: { organization: ids.orgA, phone: '+919812345678' } }), 1);
  assert.equal((await asA('GET', '/conversations')).body.data.find((c) => c.id === ids.convSms).serviceWindow.templateOnly, true, 'inbox is told only DLT templates can be sent');
});

test('sms outbound: DLT enforced (no free text, unknown template, missing params), registered template sent with its DLT id', async () => {
  smsTransport.reset();
  const post = (b) => asA('POST', `/conversations/${ids.convSms}/messages`, b);
  const free = await post({ type: 'text', body: 'Your order is on the way' });
  assert.equal(free.status, 422);
  assert.equal(free.body.error.details?.code ?? free.body.error.code ?? 'DLT_TEMPLATE_REQUIRED', 'DLT_TEMPLATE_REQUIRED');
  assert.equal((await post({ type: 'template', template: { id: 'unregistered-9', name: 'x', category: 'utility', params: [] } })).status, 422);
  assert.equal((await post({ type: 'template', template: { id: '1107161111111', name: 'x', category: 'utility', params: ['Asha'] } })).status, 422, 'missing {#var#} values');
  assert.equal((await post({ type: 'media', body: 'x', media: { kind: 'image', url: 'https://x.test/a.png' } })).status, 422);
  assert.equal(smsTransport.calls.length, 0, 'nothing reached the provider');

  const ok = await post({ type: 'template', template: { id: '1107161111111', name: 'client label', category: 'utility', params: ['Asha', 'A-77', 'Friday'] } });
  assert.equal(ok.status, 201);
  const msg = await sentMsg(ok.body.data.id);
  assert.equal(msg.body, 'Hi Asha, order A-77 ships on Friday.');
  assert.equal(smsTransport.calls.length, 1);
  const f = smsTransport.calls[0].form;
  assert.deepEqual([f.send_to, f.mask, f.principalEntityId, f.dltTemplateId, f.msg], ['919812345678', 'ACMEIN', '1101234567890123456', '1107161111111', 'Hi Asha, order A-77 ships on Friday.']);
  assert.equal(f.password, '••••', 'the recorded call never holds the password');
  assert.match(msg.providerMessageId, /^mock-sms-/);
  ids.smsMsg = msg;
});

test('sms delivery reports: forward-only status updates, also when the report beats the send response', async () => {
  const mid = ids.smsMsg.providerMessageId;
  assert.deepEqual((await sms({ externalId: mid, status: 'DELIVERED' })).body, { ok: true, matched: true, applied: true });
  assert.equal((await db(MSG).findOne({ where: { id: ids.smsMsg.id } })).status, 'delivered');
  assert.equal((await sms({ externalId: mid, status: 'SUBMITTED' })).body.applied, false, 'never goes backwards');
  assert.equal((await sms({ externalId: mid, status: 'FAILED' })).body.applied, false, 'a delivered message cannot fail later');
  assert.equal((await sms({ externalId: 'unknown-id', status: 'DELIVERED' })).body.matched, false);

  // failure report
  const r2 = await asA('POST', `/conversations/${ids.convSms}/messages`, { type: 'template', template: { id: '1107161111111', name: 'n', category: 'utility', params: ['A', 'B', 'C'] } });
  const m2 = await sentMsg(r2.body.data.id);
  await sms({ externalId: m2.providerMessageId, status: 'FAILED', cause: 'Number on DND list' });
  const f = await db(MSG).findOne({ where: { id: m2.id } });
  assert.deepEqual([f.status, f.errorMessage], ['failed', 'Number on DND list']);
});

test('sms outbound: provider rejection is recorded, transient failure retries once and is sent exactly once', async () => {
  smsTransport.reset();
  const mk = async (phone) => (await sms({ mobile: phone, message: 'hello', externalId: `mo-${phone}` })).body;
  await mk('919800000000');
  const conv = await db(CONV).findOne({ where: { organization: ids.orgA, externalContactId: '+919800000000' } });
  const tpl = { type: 'template', template: { id: '1107161111111', name: 'n', category: 'utility', params: ['A', 'B', 'C'] } };
  const bad = await asA('POST', `/conversations/${conv.id}/messages`, tpl);
  const failed = await sentMsg(bad.body.data.id, 'failed');
  assert.match(failed.errorMessage, /Invalid number/);

  await mk('919855555000');
  const conv2 = await db(CONV).findOne({ where: { organization: ids.orgA, externalContactId: '+919855555000' } });
  const flaky = await asA('POST', `/conversations/${conv2.id}/messages`, tpl);
  await waitFor(async () => (await db(MSG).findOne({ where: { id: flaky.body.data.id } })).attempts === 1);
  assert.equal((await db(MSG).findOne({ where: { id: flaky.body.data.id } })).status, 'queued');
  assert.ok(await smsMod().retryDue({ now: new Date(Date.now() + 120e3) }) >= 1);
  await sentMsg(flaky.body.data.id);
  assert.equal(smsTransport.calls.filter((c) => c.form.send_to === '919855555000').length, 2, 'one failed attempt + one success');
});

test('sms consent (C20): the stored DLT category wins over the client label, STOP blocks everything', async () => {
  const conv = ids.convSms;
  const sale = { type: 'template', template: { id: '1107162222222', name: 'x', category: 'utility', params: ['20%'] } }; // client lies: marketing template labelled utility
  const blocked = await asA('POST', `/conversations/${conv}/messages`, sale);
  assert.equal(blocked.status, 403, 'a promotional template needs opt-in however the client labels it');
  const consent = require('../../src/utils/connect-consent');
  const cv = await db(CONV).findOne({ where: { id: conv }, populate: { contact: true } });
  await consent.setConsent({ orgId: ids.orgA, contactId: cv.contact.id, channelType: 'sms', status: 'opted_in', source: 'manual', actorId: ids.userA });
  smsTransport.reset();
  const ok = await asA('POST', `/conversations/${conv}/messages`, sale);
  assert.equal(ok.status, 201);
  await sentMsg(ok.body.data.id);
  assert.equal(smsTransport.calls[0].form.msg, 'Sale! 20% off. Reply STOP to opt out.');

  await sms({ mobile: '919812345678', message: 'STOP', externalId: 'mo-stop' });
  assert.equal((await asA('POST', `/conversations/${conv}/messages`, { type: 'template', template: { id: '1107161111111', name: 'n', category: 'utility', params: ['A', 'B', 'C'] } })).status, 403, 'opted-out contacts get nothing');
});

test('sms: a channel for numbers outside India may allow free-form text; replies need no DLT id', async () => {
  const r = await asA('POST', '/connect-sms/channels', { name: 'UK SMS', userId: 'u2', password: 'p2', senderId: 'ACMEUK', country: 'GB', allowFreeForm: true });
  const ch = Number(r.body.data.webhookUrl.split('/').slice(-2)[0]);
  const secret = r.body.data.webhookUrl.split('/').pop();
  const inb = await sms({ mobile: '447911123456', message: 'Hello', externalId: 'uk-1' }, { channel: ch, secret });
  assert.equal(inb.status, 200);
  const conv = await db(CONV).findOne({ where: { organization: ids.orgA, channel: ch } });
  assert.equal((await asA('GET', '/conversations')).body.data.find((c) => c.id === conv.id).serviceWindow.required, false);
  smsTransport.reset();
  const out = await asA('POST', `/conversations/${conv.id}/messages`, { type: 'text', body: 'Hi from the UK desk' });
  assert.equal(out.status, 201);
  await sentMsg(out.body.data.id);
  assert.equal(smsTransport.calls[0].form.dltTemplateId, undefined);
  assert.equal(smsTransport.calls[0].form.send_to, '447911123456');
});

test('sms: the webhook secret can be rotated; the old URL stops working', async () => {
  assert.equal((await asB('POST', `/connect-sms/channels/${ids.smsA}/rotate-secret`)).status, 404);
  const r = await asA('POST', `/connect-sms/channels/${ids.smsA}/rotate-secret`);
  assert.equal(r.status, 200);
  assert.equal((await sms({ mobile: '919812345678', message: 'hi', externalId: 'mo-rot' })).status, 404);
  assert.equal((await sms({ mobile: '919812345678', message: 'hi', externalId: 'mo-rot' }, { secret: r.body.data.webhookUrl.split('/').pop() })).status, 200);
});

test('production safety: with no real sender configured the mock transports refuse to pretend a send succeeded', async () => {
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const conv = await db(CONV).findOne({ where: { id: ids.convMail } });
    const m = await db(MSG).create({ data: { organization: ids.orgA, conversation: conv.id, channel: ids.fwdA, direction: 'outbound', type: 'text', body: 'x', status: 'queued', sentAt: new Date() } });
    assert.equal((await mail().dispatch({ orgId: ids.orgA, messageId: m.id })).code, 'NOT_CONFIGURED');
    assert.match((await db(MSG).findOne({ where: { id: m.id } })).errorMessage, /not configured/);
  } finally {
    process.env.NODE_ENV = prev;
  }
});
