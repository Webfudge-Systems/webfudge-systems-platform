'use strict';

/**
 * Connect C9 "Inbox is the CRM": one-click lead/deal, link, RBAC, timeline once per message, auto-create per channel,
 * G11 score trigger, P6 events, cross-org isolation. Real Strapi on a throwaway SQLite DB; no provider is called.
 *   npm run test:connect-crm-sync   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-crm-sync-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
});
delete process.env.REDIS_URL;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

async function api(method, url, { token, body, org, headers = {}, text } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': text ? 'text/plain;charset=UTF-8' : 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const create = (uid, data) => app.entityService.create(uid, { data });
const as = (k, m, u, b) => api(m, u, { token: ids[`jwt${k}`], org: k === 'Other' ? ids.orgOther : ids.org, body: b });
const S = () => require('../../src/utils/connect-crm-sync');
const inbox = () => require('../../src/utils/connect-inbox');
const rows = (uid, where) => app.db.query(uid).findMany({ where, limit: 500 });
const timeline = (leadId) => rows('api::crm-activity.crm-activity', { leadCompany: { id: leadId }, action: 'comment' });
const leadsOf = (org) => rows('api::lead-company.lead-company', { organization: org });
let seq = 0;
async function ingest(phone, text = 'hello', { channel = ids.chWA, org = ids.org, ...extra } = {}) {
  const r = await inbox().ingestInboundMessage({ org, channel: { id: channel }, externalContactId: phone, message: { body: text, providerMessageId: `c9-${++seq}`, profileName: `Cust ${phone.slice(-4)}`, ...extra } });
  await S().idle();
  return r;
}
const settle = () => S().idle();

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
  const user = (name) => app.plugin('users-permissions').service('user').add({ username: `${name}${Date.now()}`, email: `${name.toLowerCase()}@c9.test`, firstName: name, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  const mkOrg = async (key) => {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `c9-${key}-${Date.now()}` });
    for (const a of apps) await create('api::subscription.subscription', { organization: org.id, app: a.id, status: 'active', planCode: 'free', startDate: new Date() });
    return org.id;
  };
  ids.org = await mkOrg('a');
  ids.orgOther = await mkOrg('b');
  for (const [key, role] of [['Admin', 'Admin'], ['Mem', 'Member']]) {
    const u = await user(key);
    ids[`user${key}`] = u.id;
    await addMember(app, { orgId: ids.org, userId: u.id, role });
    if (key === 'Mem') { // read-only Grow access
      const m = await app.db.query('api::organization-user.organization-user').findOne({ where: { organization: ids.org, user: u.id } });
      const ro = { access: 'read' };
      await app.db.query('api::organization-user.organization-user').update({ where: { id: m.id }, data: { customPermissions: { crm: { modules: { leads: ro, deals: ro, contacts: ro } } } } });
    }
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  const o = await user('Other');
  await addMember(app, { orgId: ids.orgOther, userId: o.id, role: 'Admin' });
  ids.jwtOther = app.plugin('users-permissions').service('jwt').issue({ id: o.id });
  ids.chWA = (await create('api::connect.channel', { name: 'WA', type: 'whatsapp', provider: 'none', externalId: '919000000020', status: 'active', organization: ids.org })).id;
  ids.chOther = (await create('api::connect.channel', { name: 'WA2', type: 'whatsapp', provider: 'none', externalId: '919000000021', status: 'active', organization: ids.orgOther })).id;
  const w = await as('Admin', 'POST', '/connect-webchat/widgets', { name: 'Site' });
  ids.widgetKey = w.body.data.widgetKey;
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('settings: defaults (web chat on), Admin only, per-channel, validated, tenant scoped', async () => {
  const d = (await as('Admin', 'GET', '/inbox/crm-sync/settings')).body.data;
  assert.equal(d.autoCreate.webchat, true);
  assert.equal(d.autoCreate.whatsapp, false);
  assert.equal(d.timelineLogging, true);
  assert.equal((await as('Mem', 'PUT', '/inbox/crm-sync/settings', { timelineLogging: false })).status, 403, 'agents cannot change settings');
  assert.equal((await as('Admin', 'PUT', '/inbox/crm-sync/settings', { defaultPipelineId: 99999 })).status, 400, 'unknown pipeline rejected');
  const u = await as('Admin', 'PUT', '/inbox/crm-sync/settings', { autoCreate: { whatsapp: true, bogus: true } });
  assert.equal(u.body.data.autoCreate.whatsapp, true);
  assert.equal(u.body.data.autoCreate.bogus, undefined);
  assert.equal((await as('Other', 'GET', '/inbox/crm-sync/settings')).body.data.autoCreate.whatsapp, false, 'other org unaffected');
  await as('Admin', 'PUT', '/inbox/crm-sync/settings', { autoCreate: { whatsapp: false } });
});

test('create lead: one click creates, second click links, existing G4 match is merged not duplicated', async () => {
  const c1 = (await ingest('9822200001', 'Need a quote for 20 seats')).conversation;
  const before = (await leadsOf(ids.org)).length;
  const a = await as('Admin', 'POST', `/inbox/conversations/${c1.id}/crm/lead`);
  assert.equal(a.status, 201);
  assert.equal(a.body.data.status, 'created');
  const lead = await app.db.query('api::lead-company.lead-company').findOne({ where: { id: a.body.data.lead.id } });
  assert.equal(lead.source, 'WHATSAPP');
  assert.match(lead.notes, /Need a quote/, 'last messages become the note');
  const b = await as('Admin', 'POST', `/inbox/conversations/${c1.id}/crm/lead`);
  assert.equal(b.status, 200);
  assert.equal(b.body.data.status, 'linked');
  assert.equal(b.body.data.lead.id, lead.id);
  assert.equal((await leadsOf(ids.org)).length, before + 1, 'no duplicate lead');
  // concurrent clicks
  const c2 = (await ingest('9822200002')).conversation;
  const rs = await Promise.all([1, 2, 3].map(() => as('Admin', 'POST', `/inbox/conversations/${c2.id}/crm/lead`)));
  assert.ok(rs.every((r) => r.status < 300));
  assert.equal(new Set(rs.map((r) => r.body.data.lead.id)).size, 1);
  // an older lead with the same phone (G4) is matched
  const { ingestLead } = require('../../src/utils/lead-ingest');
  const seeded = await ingestLead(app, { orgId: ids.org, source: 'MANUAL', lead: { fullName: 'Old Lead', phone: '+919822200003', companyName: 'Old Co' } });
  const c3 = (await ingest('9822200003')).conversation;
  const m = await as('Admin', 'POST', `/inbox/conversations/${c3.id}/crm/lead`);
  assert.equal(m.body.data.status, 'linked', "the chat contact is matched to the old lead's contact, so it is simply linked");
  assert.equal(m.body.data.lead.id, seeded.leadCompanyId);
  assert.equal((await leadsOf(ids.org)).filter((l) => l.phone === '+919822200003').length, 1);
  ids.c1 = c1.id; ids.lead1 = lead.id; ids.c3 = c3.id; ids.seeded = seeded.leadCompanyId;
});

test('create deal: pre-filled, owner = assigned agent, second click links the same deal', async () => {
  const c = (await ingest('9822200004', 'Pricing for the pro plan?')).conversation;
  await as('Admin', 'PUT', `/conversations/${c.id}/assign`, { userId: ids.userMem });
  const a = await as('Admin', 'POST', `/inbox/conversations/${c.id}/crm/deal`);
  assert.equal(a.status, 201);
  const deal = await app.db.query('api::deal.deal').findOne({ where: { id: a.body.data.dealId }, populate: { assignedTo: true, leadCompany: true, contact: true } });
  assert.equal(deal.assignedTo.id, ids.userMem);
  assert.equal(deal.source, 'WHATSAPP');
  assert.match(deal.name, /WhatsApp enquiry/);
  assert.match(deal.notes, /Pricing for the pro plan/);
  assert.ok(deal.leadCompany && deal.contact);
  const b = await as('Admin', 'POST', `/inbox/conversations/${c.id}/crm/deal`);
  assert.equal(b.status, 200);
  assert.equal(b.body.data.dealId, deal.id);
  assert.equal((await rows('api::deal.deal', { organization: ids.org, contact: deal.contact.id })).length, 1);
  ids.deal = deal.id;
});

test('link existing lead / contact / deal via search; foreign ids rejected', async () => {
  const c = (await ingest('9822200005')).conversation;
  const s = await as('Admin', 'GET', '/inbox/crm-sync/search?q=Old');
  assert.ok(s.body.data.leads.some((l) => l.id === ids.seeded));
  assert.equal((await as('Other', 'GET', '/inbox/crm-sync/search?q=Old')).body.data.leads.length, 0, 'search is org scoped');
  const l = await as('Admin', 'POST', `/inbox/conversations/${c.id}/crm/link`, { leadCompanyId: ids.seeded });
  assert.equal(l.status, 200);
  assert.equal(l.body.data.lead.id, ids.seeded);
  const d = await as('Admin', 'POST', `/inbox/conversations/${c.id}/crm/link`, { dealId: ids.deal });
  assert.equal(d.body.data.deal.id, ids.deal);
  const foreignLead = (await ingest('9833300001', 'x', { channel: ids.chOther, org: ids.orgOther })).conversation;
  const fl = await as('Other', 'POST', `/inbox/conversations/${foreignLead.id}/crm/lead`);
  assert.equal(fl.status, 201);
  assert.equal((await as('Admin', 'POST', `/inbox/conversations/${c.id}/crm/link`, { leadCompanyId: fl.body.data.lead.id })).status, 404, 'lead of another org');
  assert.equal((await as('Other', 'POST', `/inbox/conversations/${c.id}/crm/lead`)).status, 404, 'conversation of another org');
  assert.equal((await as('Admin', 'POST', `/inbox/conversations/${c.id}/crm/link`, {})).status, 400);
  ids.cLinked = c.id;
});

test('RBAC: without Grow write access nothing is created; the panel says so', async () => {
  const c = (await ingest('9822200006')).conversation;
  const before = (await leadsOf(ids.org)).length;
  for (const [p, b] of [['lead'], ['deal'], ['link', { leadCompanyId: ids.seeded }]]) {
    const r = await as('Mem', 'POST', `/inbox/conversations/${c.id}/crm/${p}`, b);
    assert.equal(r.status, 403, `member cannot ${p}`);
  }
  assert.equal((await leadsOf(ids.org)).length, before);
  const ctx = await as('Mem', 'GET', `/inbox/conversations/${c.id}/context`);
  assert.equal(ctx.body.data.canWrite.leads, false);
  assert.equal((await as('Admin', 'GET', `/inbox/conversations/${c.id}/context`)).body.data.canWrite.leads, true);
});

test('timeline: one entry per message (in, out, bot), idempotent, history backfilled, attachments referenced', async () => {
  const c = (await ingest('9822200007', 'first question')).conversation;
  await ingest('9822200007', 'second question', { type: 'media', media: { id: 'media-1', filename: 'spec.pdf' } });
  await as('Admin', 'POST', `/inbox/conversations/${c.id}/crm/lead`);
  const lead = (await as('Admin', 'GET', `/inbox/conversations/${c.id}/context`)).body.data.link.lead.id;
  let t = await timeline(lead);
  assert.equal(t.length, 2, 'history logged on link');
  await ingest('9822200007', 'third');
  assert.equal((await timeline(lead)).length, 3);
  const out = await as('Admin', 'POST', `/conversations/${c.id}/messages`, { body: 'Sure, sending the quote' });
  assert.equal(out.status, 201);
  await settle();
  await app.db.query('api::connect.message').create({ data: { organization: ids.org, conversation: c.id, channel: ids.chWA, direction: 'outbound', type: 'text', body: 'Auto-reply from bot', status: 'queued', sentAt: new Date() } });
  await S().afterMessage({ orgId: ids.org, conversationId: c.id, direction: 'outbound' });
  await S().afterMessage({ orgId: ids.org, conversationId: c.id, direction: 'outbound' });
  await S().logTimeline(ids.org, c.id);
  t = await timeline(lead);
  const metas = t.map((a) => a.meta.connect);
  assert.equal(t.length, 5, 'exactly once per message');
  assert.equal(new Set(metas.map((m) => m.messageId)).size, 5);
  assert.deepEqual(metas.map((m) => m.sender).sort(), ['agent', 'bot', 'customer', 'customer', 'customer']);
  assert.ok(metas.every((m) => m.href.includes(String(c.id)) && m.channel === 'whatsapp'));
  assert.deepEqual(metas.find((m) => m.media).media, { type: 'media', ref: 'media-1', name: 'spec.pdf' });
  assert.ok(t.every((a) => a.summary.length <= 255));
  // duplicate provider delivery adds nothing
  const dup = await inbox().ingestInboundMessage({ org: ids.org, channel: { id: ids.chWA }, externalContactId: '9822200007', message: { body: 'third', providerMessageId: `c9-${seq}` } });
  assert.equal(dup.duplicate, true);
  await settle();
  assert.equal((await timeline(lead)).length, 5);
  // logging off: no new entries
  await as('Admin', 'PUT', '/inbox/crm-sync/settings', { timelineLogging: false });
  await ingest('9822200007', 'while off');
  assert.equal((await timeline(lead)).length, 5);
  await as('Admin', 'PUT', '/inbox/crm-sync/settings', { timelineLogging: true });
  ids.c7 = c.id; ids.lead7 = lead;
});

test('C20: an erased / deleted conversation leaves no new timeline entries', async () => {
  const before = (await timeline(ids.lead7)).length;
  await app.db.query('api::connect.message').deleteMany({ where: { conversation: ids.c7 } });
  await app.db.query('api::connect.conversation').delete({ where: { id: ids.c7 } });
  assert.equal(await S().logTimeline(ids.org, ids.c7), 0);
  assert.equal(await S().handleMessage({ orgId: ids.org, conversationId: ids.c7, direction: 'inbound' }), null);
  assert.equal((await timeline(ids.lead7)).length, before);
});

test('auto-create: per-channel setting; off by default for WhatsApp, on for web chat; links once', async () => {
  const off = (await ingest('9844400001', 'hi there')).conversation;
  assert.equal((await as('Admin', 'GET', `/inbox/conversations/${off.id}/context`)).body.data.link.lead, null, 'WhatsApp auto-create is off');
  await as('Admin', 'PUT', '/inbox/crm-sync/settings', { autoCreate: { whatsapp: true } });
  const on = (await ingest('9844400002', 'Do you ship to Pune?')).conversation;
  const link = (await as('Admin', 'GET', `/inbox/conversations/${on.id}/context`)).body.data.link;
  assert.ok(link.lead, 'unknown number became a lead');
  assert.equal(link.lead.source, 'WHATSAPP');
  assert.equal((await timeline(link.lead.id)).length, 1);
  await ingest('9844400002', 'and Mumbai?');
  assert.equal((await rows('api::lead-company.lead-company', { organization: ids.org, phone: '+919844400002' })).length, 1);
  assert.equal((await timeline(link.lead.id)).length, 2);
  await as('Admin', 'PUT', '/inbox/crm-sync/settings', { autoCreate: { whatsapp: false } });
});

test('acceptance (web chat): an enquiry appears as a Grow lead with the full chat on its timeline, no manual entry', async () => {
  const ORIGIN = 'https://shop.example.com';
  const start = await api('POST', '/connect-webchat/public/session', { text: true, headers: { Origin: ORIGIN }, body: { key: ids.widgetKey, name: 'Asha Rao', phone: '+91 98765 43210', consent: true, pageUrl: `${ORIGIN}/pricing`, utm: { utm_source: 'google', utm_campaign: 'spring' } } });
  assert.ok(start.status < 300, `session ${start.status}`);
  const token = start.body.token || start.body.data?.token;
  for (const body of ['Hi, interested in the Pro plan', 'Can I get a demo?']) {
    const r = await api('POST', '/connect-webchat/public/messages', { text: true, headers: { Origin: ORIGIN }, body: { token, body } });
    assert.ok(r.status < 300);
  }
  await settle();
  const lead = (await leadsOf(ids.org)).find((l) => l.phone === '+919876543210');
  assert.ok(lead, 'lead exists');
  assert.equal(lead.source, 'WEBSITE_CHAT');
  const t = await timeline(lead.id);
  const chat = t.filter((a) => a.meta?.connect);
  assert.equal(chat.length, 2);
  assert.deepEqual(chat.map((a) => a.meta.connect.preview).sort(), ['Can I get a demo?', 'Hi, interested in the Pro plan']);
  const conv = await app.db.query('api::connect.conversation').findOne({ where: { id: Number(token.split('.')[0]) } });
  assert.equal(conv.metadata.crm.leadCompanyId, lead.id);
});

test('score refresh: inbound triggers the G11 entry point (debounced there), outbound does not', async () => {
  const scoring = require('../../src/utils/lead-scoring');
  const orig = scoring.onLeadActivity;
  const calls = [];
  const runs = [];
  scoring.onLeadActivity = (strapi, leadId, trigger) => { calls.push([leadId, trigger]); scoring.scheduleRescore(strapi, leadId, { delayMs: 40, runner: async (id, tr) => runs.push([id, tr]), trigger }); };
  try {
    const c = (await ingest('9855500001')).conversation;
    await as('Admin', 'POST', `/inbox/conversations/${c.id}/crm/lead`);
    await as('Admin', 'PUT', '/inbox/crm-sync/settings', { timelineLogging: false }); // isolate our explicit trigger from the timeline's activity hook
    calls.length = 0; runs.length = 0;
    for (const t of ['a', 'b', 'c']) await ingest('9855500001', t);
    assert.equal(calls.length, 3);
    assert.ok(calls.every(([, tr]) => tr === 'comment'));
    await as('Admin', 'POST', `/conversations/${c.id}/messages`, { body: 'reply' });
    await settle();
    assert.equal(calls.length, 3, 'outbound does not rescore');
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(runs.length, 1, 'burst coalesced into one rescore');
  } finally {
    await as('Admin', 'PUT', '/inbox/crm-sync/settings', { timelineLogging: true });
    scoring.onLeadActivity = orig;
  }
});

test('P6 events: message.received, conversation.created, lead.linked, conversation.status_changed', async () => {
  const wf = require('../../src/utils/workflows');
  const orig = wf.emit;
  const seen = [];
  wf.emit = (strapi, event, opts) => { seen.push([event, opts]); return orig(strapi, event, opts); };
  try {
    const r = await ingest('9866600001', 'event test');
    await as('Admin', 'POST', `/inbox/conversations/${r.conversation.id}/crm/lead`);
    await as('Admin', 'PUT', `/conversations/${r.conversation.id}/status`, { status: 'resolved' });
    const names = seen.map(([e]) => e);
    for (const e of ['message.received', 'conversation.created', 'lead.linked', 'conversation.status_changed']) assert.ok(names.includes(e), `${e} emitted`);
    const linked = seen.find(([e]) => e === 'lead.linked')[1];
    assert.equal(linked.orgId, ids.org);
    assert.ok(linked.payload.lead.id && linked.payload.lead.assignedTo !== undefined);
    assert.equal(names.filter((e) => e === 'lead.linked').length, 1, 'lead.linked once per link');
    const { EVENTS, TRIGGER_EVENT } = require('../../src/utils/workflows/events');
    assert.ok(EVENTS['lead.linked'] && TRIGGER_EVENT.trigger_lead_linked === 'lead.linked');
  } finally {
    wf.emit = orig;
  }
});

test('cross-org: org B sees none of org A timeline, leads or settings', async () => {
  assert.equal((await leadsOf(ids.orgOther)).every((l) => l.organization !== ids.org), true);
  const acts = await rows('api::crm-activity.crm-activity', { organization: ids.orgOther });
  assert.ok(acts.every((a) => a.meta?.connect?.conversationId !== ids.c1));
  assert.equal((await as('Other', 'POST', `/inbox/conversations/${ids.c1}/crm/deal`)).status, 404);
});
