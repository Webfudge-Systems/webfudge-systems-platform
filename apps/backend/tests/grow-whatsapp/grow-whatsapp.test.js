'use strict';

/**
 * Grow G8 "WhatsApp inside the record": thread on lead / contact / deal, reply from the record, template outside the 24h window,
 * consent (C20), no-Connect / no-channel states, Grow RBAC, tenant isolation. Real Strapi on a throwaway SQLite DB.
 * The Gupshup transport is the in-memory mock: nothing here touches the network.
 *   npm run test:grow-whatsapp   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-grow-whatsapp-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  GUPSHUP_TRANSPORT: 'mock', AI_PROVIDER: 'mock', AI_EMBEDDINGS_PROVIDER: 'hash',
});
delete process.env.REDIS_URL;
delete process.env.GUPSHUP_API_KEY;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

const gs = () => require('../../src/utils/connect-whatsapp/gupshup');
const inbox = () => require('../../src/utils/connect-inbox');
const db = (uid) => app.db.query(uid);
const create = (uid, data) => app.entityService.create(uid, { data });

async function api(method, url, { token, body, org } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const as = (who, method, url, body) => api(method, url, { token: ids[`jwt${who}`], org: ids[`org${who === 'Other' ? 'B' : who === 'Empty' ? 'C' : 'A'}`], body });
const thread = (who, q) => as(who, 'GET', `/crm-whatsapp/thread?${q}`);
const send = (who, b) => as(who, 'POST', '/crm-whatsapp/send', b);

async function waitFor(fn, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 40));
  }
}
const tplMsg = { type: 'template', template: { id: 'tpl-hello-1', name: 'hello', language: 'en', params: ['Asha'] } };
let transport;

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
  const connectApp = await appOf('connect', 'Connect');
  const crmApp = await appOf('crm', 'Grow');
  const sub = (org, a) => create('api::subscription.subscription', { organization: org, app: a.id, status: 'active', planCode: 'free', startDate: new Date() });
  const user = (name) => app.plugin('users-permissions').service('user').add({ username: `${name}${Date.now()}`, email: `${name.toLowerCase()}@g8.test`, firstName: name, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  const mkOrg = async (key, apps) => {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `g8-${key}-${Date.now()}` });
    for (const a of apps) await sub(org.id, a);
    return org.id;
  };
  ids.orgA = await mkOrg('a', [connectApp, crmApp]); // Connect + Grow + a WhatsApp channel
  ids.orgB = await mkOrg('b', [crmApp]); // Grow only
  ids.orgC = await mkOrg('c', [connectApp, crmApp]); // Connect + Grow, no WhatsApp channel
  const member = async (key, orgId, role, perm) => {
    const u = await user(key);
    ids[`user${key}`] = u.id;
    await addMember(app, { orgId, userId: u.id, role });
    if (perm) {
      const m = await db('api::organization-user.organization-user').findOne({ where: { organization: orgId, user: u.id } });
      await db('api::organization-user.organization-user').update({ where: { id: m.id }, data: { customPermissions: { crm: { modules: { leads: perm, deals: perm, contacts: perm } } } } });
    }
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  };
  await member('A', ids.orgA, 'Admin');
  await member('Reader', ids.orgA, 'Member', { access: 'read' });
  await member('Writer', ids.orgA, 'Member', { access: 'write' });
  await member('Other', ids.orgB, 'Admin');
  await member('Empty', ids.orgC, 'Admin');
  const credentials = { apiKey: 'gs_key_' + crypto.randomBytes(8).toString('hex'), appName: 'WfApp', sourceNumber: '919800000000', webhookSecret: 'whsec_x', signatureSecret: 'sig_x' };
  const ch = await create('api::connect.channel', { name: 'WA', type: 'whatsapp', provider: 'gupshup', externalId: '919800000000', status: 'active', organization: ids.orgA, ...inbox().credentialColumns(credentials, encryptCredentials) });
  ids.ch = ch.id;
  const mk = (o, extra) => create('api::lead-company.lead-company', { organization: o, ...extra });
  ids.lead = (await mk(ids.orgA, { companyName: 'Acme Traders', phone: '+91 98765 43210', email: 'buyer@acme.test' })).id;
  ids.leadNoPhone = (await mk(ids.orgA, { companyName: 'Ghost Ltd' })).id;
  ids.leadC = (await mk(ids.orgC, { companyName: 'Quiet Co', phone: '+91 98111 11111' })).id;
  ids.deal = (await create('api::deal.deal', { organization: ids.orgA, name: 'Acme rollout', stage: 'discovery', leadCompany: ids.lead })).id;
  transport = gs().createMockTransport();
  gs().setTransport(transport);
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('states: anonymous refused; no Connect and no channel give a clear state, never an error', async () => {
  assert.equal((await api('GET', `/crm-whatsapp/thread?leadCompanyId=${ids.lead}`)).status, 401);
  const noConnect = await api('GET', '/crm-whatsapp/thread?leadCompanyId=1', { token: ids.jwtOther, org: ids.orgB });
  assert.equal(noConnect.status, 404, 'org B has no such lead');
  const lb = await create('api::lead-company.lead-company', { organization: ids.orgB, companyName: 'B Lead', phone: '+91 90000 00001' });
  const nc = await api('GET', `/crm-whatsapp/thread?leadCompanyId=${lb.id}`, { token: ids.jwtOther, org: ids.orgB });
  assert.equal(nc.body.data.state, 'no_connect');
  assert.equal(nc.body.data.canSend, false);
  assert.equal((await api('POST', '/crm-whatsapp/send', { token: ids.jwtOther, org: ids.orgB, body: { leadCompanyId: lb.id, ...tplMsg } })).status, 409);
  assert.equal((await thread('Empty', `leadCompanyId=${ids.leadC}`)).body.data.state, 'no_channel');
  const s = await send('Empty', { leadCompanyId: ids.leadC, ...tplMsg });
  assert.equal(s.status, 409);
  assert.equal(s.body.error.details.code, 'NO_CHANNEL');
  assert.equal(transport.calls.length, 0);
});

test('tenant: another org cannot read or message this org\'s records; ids must be this org\'s', async () => {
  const r = await api('GET', `/crm-whatsapp/thread?leadCompanyId=${ids.lead}`, { token: ids.jwtOther, org: ids.orgB });
  assert.equal(r.status, 404);
  const s = await api('POST', '/crm-whatsapp/send', { token: ids.jwtOther, org: ids.orgB, body: { leadCompanyId: ids.lead, ...tplMsg } });
  assert.ok([404, 409].includes(s.status), `got ${s.status}`);
  assert.equal(transport.calls.length, 0);
  assert.equal((await thread('A', 'dealId=999999')).status, 404);
  assert.equal((await thread('A', '')).status, 400);
});

test('lead without a phone and without a chat: no_phone; with a phone: ready, window closed, nothing created by reading', async () => {
  assert.equal((await thread('A', `leadCompanyId=${ids.leadNoPhone}`)).body.data.state, 'no_phone');
  const before = await db('api::contact.contact').count({ where: { organization: ids.orgA } });
  const t = (await thread('A', `leadCompanyId=${ids.lead}`)).body.data;
  assert.equal(t.state, 'ready');
  assert.equal(t.conversation, null);
  assert.equal(t.serviceWindow.open, false);
  assert.equal(t.canSend, true);
  assert.equal(t.record.phone, '+919876543210');
  assert.equal(await db('api::contact.contact').count({ where: { organization: ids.orgA } }), before, 'GET creates nothing');
});

test('first message to a new lead must be a template: text is 422, template goes through the mock transport and lands on the timeline', async () => {
  const text = await send('A', { leadCompanyId: ids.lead, type: 'text', body: 'Hi there' });
  assert.equal(text.status, 422);
  assert.equal(text.body.error.details.templateRequired, true);
  assert.equal(transport.calls.length, 0);
  const bad = await send('A', { leadCompanyId: ids.lead, type: 'template', template: {} });
  assert.equal(bad.status, 400);

  // C20: a template with no stored category counts as marketing, so a contact who never opted in is refused (and the panel says why)
  const blocked = await send('A', { leadCompanyId: ids.lead, ...tplMsg, template: { ...tplMsg.template, category: 'utility' } });
  assert.equal(blocked.status, 403, 'a client-claimed category does not skip the opt-in rule');
  assert.equal(blocked.body.error.details.code, 'CONSENT_BLOCKED');
  assert.equal(transport.calls.length, 0);
  const pre = (await thread('A', `leadCompanyId=${ids.lead}`)).body.data;
  assert.equal(pre.consent.canTemplate, false);
  assert.equal(pre.consent.reason, 'no_opt_in');
  ids.contact = pre.conversation.contact.id;
  await require('../../src/utils/connect-consent').setConsent({ orgId: ids.orgA, contactId: ids.contact, channelType: 'whatsapp', status: 'opted_in', source: 'manual', reason: 'web form' });

  const r = await send('A', { leadCompanyId: ids.lead, ...tplMsg });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  ids.conv = r.body.data.conversationId;
  const msg = await waitFor(async () => { const m = await db('api::connect.message').findOne({ where: { id: r.body.data.message.id } }); return m.status === 'sent' && m; });
  assert.match(msg.providerMessageId, /^mock-gs-/);
  assert.equal(transport.calls.length, 1);
  assert.match(transport.calls[0].url, /\/template\/msg$/);
  assert.equal(transport.calls[0].form.destination, '919876543210');
  assert.deepEqual(JSON.parse(transport.calls[0].form.template), { id: 'tpl-hello-1', params: ['Asha'] });
  const conv = await db('api::connect.conversation').findOne({ where: { id: ids.conv }, populate: { contact: true } });
  assert.equal(conv.contact.phone, '+919876543210');
  assert.equal(conv.metadata.crm.leadCompanyId, ids.lead, 'chat is linked to the lead (C9)');
  assert.equal((await db('api::contact.contact').findOne({ where: { id: ids.contact }, populate: { leadCompany: true } })).leadCompany.id, ids.lead);
  await require('../../src/utils/connect-crm-sync').idle();
  const acts = await db('api::crm-activity.crm-activity').findMany({ where: { leadCompany: ids.lead, action: 'comment' } });
  assert.ok(acts.some((a) => /WhatsApp/.test(a.summary)), 'message shows on the lead timeline');
  const t = (await thread('A', `leadCompanyId=${ids.lead}`)).body.data;
  assert.equal(t.conversation.id, ids.conv);
  assert.equal(t.messages.length, 1);
  assert.equal(t.messages[0].direction, 'outbound');
  assert.equal(t.messages[0].type, 'template');
  const again = await send('A', { leadCompanyId: ids.lead, ...tplMsg });
  assert.equal(again.body.data.conversationId, ids.conv, 'one chat per contact, never a duplicate');
});

test('after the customer replies: same thread on lead, contact and deal, text and attachment inside the window, https only', async () => {
  await inbox().ingestInboundMessage({ org: ids.orgA, channel: { id: ids.ch }, externalContactId: '919876543210', message: { body: 'Yes, send the quote', providerMessageId: 'g8-in-1' } });
  await require('../../src/utils/connect-crm-sync').idle();
  for (const q of [`leadCompanyId=${ids.lead}`, `contactId=${ids.contact}`]) {
    const t = (await thread('A', q)).body.data;
    assert.equal(t.conversation.id, ids.conv, q);
    assert.equal(t.serviceWindow.open, true);
    assert.equal(t.messages.at(-1).body, 'Yes, send the quote');
    assert.equal(t.messages.at(-1).direction, 'inbound');
  }
  assert.equal((await thread('A', `dealId=${ids.deal}`)).body.data.conversation.id, ids.conv, 'deal finds its lead\'s chat');
  const calls = transport.calls.length;
  const r = await send('A', { dealId: ids.deal, type: 'text', body: 'Sending it now' });
  assert.equal(r.status, 201);
  await waitFor(() => transport.calls.length > calls);
  assert.deepEqual(JSON.parse(transport.calls.at(-1).form.message), { type: 'text', text: 'Sending it now' });
  const c2 = transport.calls.length;
  const file = await send('A', { contactId: ids.contact, media: { kind: 'document', url: 'https://cdn.example/quote.pdf', filename: 'quote.pdf', caption: 'Quote' } });
  assert.equal(file.status, 201);
  await waitFor(() => transport.calls.length > c2);
  assert.equal(JSON.parse(transport.calls.at(-1).form.message).filename, 'quote.pdf');
  assert.equal((await send('A', { contactId: ids.contact, media: { url: 'http://insecure.example/a.pdf' } })).status, 400);
  assert.equal((await send('A', { contactId: ids.contact, type: 'text', body: '   ' })).status, 400);
  const link = (await db('api::connect.conversation').findOne({ where: { id: ids.conv } })).metadata.crm;
  assert.equal(link.dealId, ids.deal, 'sending from the deal links the chat to the deal');
});

test('RBAC: read-only Grow member can read the thread but not send; an agent cannot take over someone else\'s chat', async () => {
  const calls = transport.calls.length;
  assert.equal((await thread('Reader', `leadCompanyId=${ids.lead}`)).status, 200);
  assert.equal((await send('Reader', { leadCompanyId: ids.lead, type: 'text', body: 'nope' })).status, 403);
  // the Admin claimed the chat when replying; a write-access agent is refused
  const w = await send('Writer', { leadCompanyId: ids.lead, type: 'text', body: 'taking over' });
  assert.ok([403, 409].includes(w.status), `got ${w.status}`);
  assert.equal(transport.calls.length, calls);
  assert.equal((await thread('Writer', `leadCompanyId=${ids.lead}`)).body.data.conversation, null, 'agents do not see others\' chats');
});

test('consent (C20): an opted-out contact is shown as such and every send is refused, free-form and template', async () => {
  await require('../../src/utils/connect-consent').setConsent({ orgId: ids.orgA, contactId: ids.contact, channelType: 'whatsapp', status: 'opted_out', source: 'manual', reason: 'asked to stop' });
  const t = (await thread('A', `leadCompanyId=${ids.lead}`)).body.data;
  assert.equal(t.consent.optedOut, true);
  assert.equal(t.consent.canFreeForm, false);
  const calls = transport.calls.length;
  for (const b of [{ type: 'text', body: 'hello?' }, tplMsg]) {
    const r = await send('A', { leadCompanyId: ids.lead, ...b });
    assert.equal(r.status, 403);
    assert.equal(r.body.error.details.code, 'CONSENT_BLOCKED');
  }
  assert.equal(transport.calls.length, calls, 'nothing reached the provider');
});
