'use strict';

/**
 * Connect C13: chatbot flows, real Strapi on a throwaway SQLite DB.
 *   npm run test:connect-flows   (from apps/backend)
 */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-flows-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  CONNECT_FLOW_LIMIT_FREE: '3', WEBCHAT_IP_LIMIT_PER_MIN: '10000',
});
delete process.env.REDIS_URL;

let app; let base; let F; let I;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

async function raw(method, url, { token, body, org } = {}) {
  const t0 = Date.now();
  try { try { return await raw0(method, url, { token, body, org }); } catch (err) { if (/fetch failed/.test(String(err))) return await raw0(method, url, { token, body, org }); throw err; } } finally { if (process.env.TEST_TIMING) realLog(`${method} ${url} ${Date.now() - t0}ms`); }
}
async function raw0(method, url, { token, body, org } = {}) {
  const res = await fetch(`${base}/api${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const asA = (m, u, b) => raw(m, u, { token: ids.jwtA, org: ids.orgA, body: b });
const asB = (m, u, b) => raw(m, u, { token: ids.jwtB, org: ids.orgB, body: b });
const create = (uid, data) => app.entityService.create(uid, { data });
const db = (uid) => app.db.query(uid);
let T0 = Date.now();
const lap = (l) => { if (process.env.TEST_TIMING) realLog(`LAP ${l} +${Date.now() - T0}ms`); T0 = Date.now(); };

const n = (id, type, config = {}) => ({ id, type, position: { x: 0, y: 0 }, config });
const e = (source, target, sourceHandle) => ({ source, target, ...(sourceHandle ? { sourceHandle } : {}) });
const graphOf = (nodes, edges) => ({ nodes: [n('s', 'start'), ...nodes], edges });

let seq = 0;
/** A fresh visitor on org A's (or B's) webchat channel: returns a `say` helper that ingests an inbound message and waits for the bot. */
function visitor(org = 'A') {
  const orgId = ids[`org${org}`]; const channel = { id: ids[`chan${org}`] }; const ext = `v_t${++seq}`;
  const out = { convId: null };
  out.say = async (body, extra = {}) => {
    const r = await I.ingestInboundMessage({ org: orgId, channel, externalContactId: ext, message: { type: extra.interactive ? 'interactive' : 'text', body, interactive: extra.interactive, profileName: 'Asha Rao', phone: `+9198765${String(10000 + seq).slice(-5)}`, providerMessageId: `p${seq}-${Math.random()}` } });
    out.convId = r.conversation.id; out.contactId = r.conversation.contact.id;
    const t0 = Date.now();
    await F.settle();
    if (process.env.TEST_TIMING) realLog(`say(${body}) settle ${Date.now() - t0}ms`);
    return r;
  };
  out.pick = (id, title) => out.say(title, { interactive: { reply: { id, title } } });
  out.bot = async () => (await db(I.UID.message).findMany({ where: { conversation: out.convId, direction: 'outbound' }, orderBy: { id: 'asc' } }));
  out.last = async () => (await out.bot()).at(-1);
  out.conv = () => db(I.UID.conversation).findOne({ where: { id: out.convId } });
  out.session = () => db(F.UID.session).findOne({ where: { conversation: out.convId }, orderBy: { id: 'desc' } });
  return out;
}
async function newFlow(org, { name = 'F', trigger = { type: 'first_message', config: {} }, graph, publish = true, settings }) {
  const orgId = ids[`org${org}`];
  const f = await F.create(orgId, { name, triggerType: trigger.type, triggerConfig: trigger.config, draftGraph: graph });
  if (settings) await F.update(orgId, f.id, { settings });
  return publish ? F.publish(orgId, f.id) : f;
}
const clearFlows = async () => { for (const org of ['A', 'B']) for (const f of (await F.list(ids[`org${org}`])).flows) await F.remove(ids[`org${org}`], f.id); };

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  F = require('../../src/utils/connect-flows');
  I = require('../../src/utils/connect-inbox');
  const { addMember } = require('../../src/utils/saas-org');
  const appOf = async (slug, name) => { const [a] = await app.entityService.findMany('api::app.app', { filters: { slug }, limit: 1 }); return a || create('api::app.app', { name, slug }); };
  const connectApp = await appOf('connect', 'Connect');
  const crmApp = await appOf('crm', 'Grow');
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `fl-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    for (const a of [connectApp, crmApp]) await create('api::subscription.subscription', { organization: org.id, app: a.id, status: 'active', planCode: 'free', startDate: new Date() });
    const u = await app.plugin('users-permissions').service('user').add({ username: `Mgr${key}${Date.now()}`, email: `mgr${key.toLowerCase()}@fl.test`, firstName: `Mgr${key}`, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`user${key}`] = u.id;
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
    const w = await raw('POST', '/connect-webchat/widgets', { token: ids[`jwt${key}`], org: org.id, body: { name: `Site ${key}` } });
    ids[`chan${key}`] = w.body.data.id;
  }
});

beforeEach(async () => { await clearFlows(); });

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('lead qualification template: buttons, answers land in Grow fields, lead + deal created, handed to an agent', async () => {
  const tpl = (await asA('GET', '/connect-flow/templates')).body.data.find((t) => t.key === 'lead_qualification');
  const made = await asA('POST', '/connect-flow/flows', { template: 'lead_qualification' });
  assert.equal(made.status, 200);
  const flowId = made.body.data.id;
  assert.equal((await asA('POST', `/connect-flow/flows/${flowId}/publish`)).status, 200);
  assert.ok(tpl.graph.nodes.length > 5);

  const v = visitor();
  await v.say('Hello there');
  let m = await v.last();
  assert.match(m.body, /name/i);
  await v.say('Priya Nair');
  await v.say('not an email');
  assert.match((await v.last()).body, /company|name|address/i);
  await v.say('priya@acme.in');
  await v.say('Acme Traders');
  m = await v.last();
  assert.equal(m.type, 'interactive');
  assert.deepEqual(m.interactive.options.map((o) => o.id), ['crm', 'inbox', 'other']);
  await v.pick('crm', 'CRM');
  await v.say('75,000');
  lap('after budget');
  const msgs = await v.bot();
  lap('bot');
  assert.match(msgs.at(-1).body, /senior teammate/);
  const contact = await db('api::contact.contact').findOne({ where: { id: v.contactId }, populate: { leadCompany: true } });
  assert.equal(contact.firstName, 'Priya');
  assert.equal(contact.lastName, 'Nair');
  assert.equal(contact.email, 'priya@acme.in');
  assert.equal(contact.companyName, 'Acme Traders');
  lap('contact');
  assert.ok(contact.leadCompany?.id, 'contact linked to the lead');
  const deal = await db('api::deal.deal').findOne({ where: { organization: ids.orgA, name: 'Chat: Acme Traders' }, populate: { leadCompany: true } });
  assert.ok(deal, 'deal created');
  assert.equal(deal.leadCompany.id, contact.leadCompany.id);
  lap('deal');
  const conv = await v.conv();
  lap('conv');
  assert.equal(conv.metadata.automation.handler, 'human');
  assert.equal((await v.session()).status, 'handoff');
  assert.ok(conv.tags.includes('bot-handoff'));
  assert.equal((await db(I.UID.conversation).findOne({ where: { id: conv.id }, populate: { assignee: true } })).assignee?.id, ids.userA);
  lap('assignee');
  // smaller budget: lead only, no deal, session completes and handler is cleared
  const w = visitor();
  for (const t of ['hi', 'Ravi Kumar', 'ravi@small.in', 'Small Co']) await w.say(t);
  await w.pick('other', 'Something else');
  await w.say('5000');
  lap('w done');
  assert.equal((await w.session()).status, 'completed');
  assert.equal((await w.conv()).metadata?.automation, undefined);
  assert.equal(await db('api::deal.deal').count({ where: { organization: ids.orgA, name: 'Chat: Small Co' } }), 0);
  assert.equal((await asA('GET', `/connect-flow/flows/${flowId}`)).body.data.sessions.total, 2);
  await clearFlows();
});

test('question saves into a Grow custom field (G1), standard field and number validation', async () => {
  await create('api::crm-custom-field.crm-custom-field', { organization: ids.orgA, entity: 'contact', key: 'budget', label: 'Budget', type: 'number', sortOrder: 1 });
  await newFlow('A', { graph: graphOf([n('q', 'question', { text: 'Budget?', variable: 'b', validate: 'number', saveTo: { entity: 'contact', field: 'custom:budget' } }), n('x', 'end', { text: 'ok' })], [e('s', 'q'), e('q', 'x')]) });
  const v = visitor();
  await v.say('hi');
  await v.say('lots');
  assert.equal((await v.session()).status, 'waiting_input', 'invalid number is re-asked');
  await v.say('25,000');
  if (process.env.TEST_TIMING) realLog(JSON.stringify((await db(F.UID.step).findMany({ where: { event: 'save_failed' } })).map((x) => x.data)));
  const c = await db('api::contact.contact').findOne({ where: { id: v.contactId } });
  assert.equal(c.customFields.budget, 25000);
  await clearFlows();
});

test('triggers: keyword, first message, outside business hours, priority', async () => {
  const mk = (text) => graphOf([n('m', 'message', { text }), n('x', 'end')], [e('s', 'm'), e('m', 'x')]);
  const closed = { enabled: true, timezone: 'UTC', days: [], start: '09:00', end: '18:00' };
  await newFlow('A', { name: 'kw', trigger: { type: 'keyword', config: { keywords: ['pricing'] } }, graph: mk('KW') });
  await newFlow('A', { name: 'first', trigger: { type: 'first_message', config: {} }, graph: mk('FIRST') });
  await newFlow('A', { name: 'off', trigger: { type: 'outside_hours', config: { hours: closed } }, graph: mk('OFFHOURS') });
  let v = visitor();
  await v.say('what is your pricing please');
  assert.equal((await v.last()).body, 'KW', 'keyword wins over outside-hours and first-message');
  v = visitor();
  await v.say('hello');
  assert.equal((await v.last()).body, 'OFFHOURS', 'outside hours wins over first message');
  await clearFlows();
  await newFlow('A', { name: 'first', trigger: { type: 'first_message', config: {} }, graph: mk('FIRST') });
  await newFlow('A', { name: 'kw', trigger: { type: 'keyword', config: { keywords: ['pricing'], match: 'exact' } }, graph: mk('KW') });
  v = visitor();
  await v.say('hello');
  assert.equal((await v.last()).body, 'FIRST');
  await v.say('second message');
  assert.equal((await v.bot()).length, 1, 'first_message only fires on the first message');
  await v.say('pricing');
  assert.equal((await v.last()).body, 'KW');
  v = visitor();
  await v.say('hello and pricing');
  assert.equal((await v.last()).body, 'FIRST', 'exact keyword needs the whole message');
  const { triggerMatches } = F;
  assert.equal(triggerMatches({ triggerType: 'ad_click', triggerConfig: {} }, { text: 'x', isFirst: true }), false, 'ad_click is unavailable');
  assert.equal(triggerMatches({ triggerType: 'outside_hours', triggerConfig: {} }, { hours: { enabled: false } }), false);
  await clearFlows();
});

test('draft vs published, validation blocks publishing, unavailable ad trigger, plan limit', async () => {
  const bad = await asA('POST', '/connect-flow/flows', { name: 'Bad' });
  const id = bad.body.data.id;
  const pub = await asA('POST', `/connect-flow/flows/${id}/publish`);
  assert.equal(pub.status, 422);
  assert.ok(pub.body.error.details.problems.length);
  await asA('PUT', `/connect-flow/flows/${id}`, { triggerType: 'ad_click', draftGraph: graphOf([n('m', 'message', { text: 'x' }), n('x', 'end')], [e('s', 'm'), e('m', 'x')]) });
  assert.match(JSON.stringify((await asA('POST', `/connect-flow/flows/${id}/publish`)).body), /not available yet/);
  assert.equal((await asA('PUT', `/connect-flow/flows/${id}`, { triggerType: 'nope' })).status, 400);
  await asA('PUT', `/connect-flow/flows/${id}`, { triggerType: 'first_message' });
  assert.equal((await asA('POST', `/connect-flow/flows/${id}/publish`)).status, 200);
  const g = graphOf([n('m', 'message', { text: 'x' }), n('x', 'end')], [e('s', 'm'), e('m', 'x')]);
  for (let i = 0; i < 2; i++) await newFlow('A', { graph: g });
  const over = await newFlow('A', { graph: g, publish: false });
  const r = await asA('POST', `/connect-flow/flows/${over.id}/publish`);
  assert.equal(r.status, 402);
  assert.equal(r.body.error.details.code, 'FLOW_LIMIT');
  const l = (await asA('GET', '/connect-flow/flows')).body.data;
  assert.equal(l.plan.limit, 3);
  assert.equal(l.plan.used, 3);
  assert.equal((await asA('POST', `/connect-flow/flows/${id}/unpublish`)).body.data.status, 'paused');
  assert.equal((await asA('POST', `/connect-flow/flows/${over.id}/publish`)).status, 200, 'pausing frees a slot');
  await clearFlows();
});

test('flow versioning: editing and republishing does not change in-flight conversations', async () => {
  const mk = (q) => graphOf([n('q', 'question', { text: q, variable: 'a' }), n('x', 'end', { text: 'done {{a}}' })], [e('s', 'q'), e('q', 'x')]);
  const f = await newFlow('A', { graph: mk('Version one?') });
  const v1 = visitor();
  await v1.say('hi');
  assert.equal((await v1.last()).body, 'Version one?');
  await F.update(ids.orgA, f.id, { draftGraph: mk('Version two?') });
  const pub = await F.publish(ids.orgA, f.id);
  assert.equal(pub.publishedVersion, 2);
  await v1.say('answer');
  assert.equal((await v1.last()).body, 'done answer');
  assert.equal((await v1.session()).version, 1);
  const v2 = visitor();
  await v2.say('hi');
  assert.equal((await v2.last()).body, 'Version two?');
  assert.equal((await v2.session()).version, 2);
  await clearFlows();
});

test('handler convention: only acts when handler is empty or flow; ai/human take over', async () => {
  const g = graphOf([n('q', 'question', { text: 'Name?', variable: 'a' }), n('x', 'end', { text: 'bye' })], [e('s', 'q'), e('q', 'x')]);
  await newFlow('A', { trigger: { type: 'keyword', config: { keywords: ['hi'] } }, graph: g });
  for (const handler of ['ai', 'human']) {
    const v = visitor();
    const first = await I.ingestInboundMessage({ org: ids.orgA, channel: { id: ids.chanA }, externalContactId: `v_h${handler}`, message: { body: 'ok', phone: '+919811100001', providerMessageId: `h-${handler}` } });
    await db(I.UID.conversation).update({ where: { id: first.conversation.id }, data: { metadata: { automation: { handler } } } });
    await I.ingestInboundMessage({ org: ids.orgA, channel: { id: ids.chanA }, externalContactId: `v_h${handler}`, message: { body: 'hi', providerMessageId: `h2-${handler}` } });
    await F.settle();
    assert.equal(await db(F.UID.session).count({ where: { conversation: first.conversation.id } }), 0, `${handler}: no session`);
    assert.equal(await db(I.UID.message).count({ where: { conversation: first.conversation.id, direction: 'outbound' } }), 0, `${handler}: no bot message`);
    assert.equal((await db(I.UID.conversation).findOne({ where: { id: first.conversation.id } })).metadata.automation.handler, handler, 'handler untouched');
    void v;
  }
  // a running session sets handler=flow and keeps other metadata; switching to ai stops the session
  const v = visitor();
  await v.say('hi');
  let conv = await v.conv();
  assert.equal(conv.metadata.automation.handler, 'flow');
  await db(I.UID.conversation).update({ where: { id: conv.id }, data: { metadata: { ...conv.metadata, automation: { handler: 'ai' } } } });
  await v.say('Asha');
  assert.equal((await v.session()).status, 'stopped');
  assert.equal((await v.session()).endedReason, 'taken_over_by_ai');
  assert.equal((await v.bot()).length, 1, 'no reply after takeover');
  await clearFlows();
});

test('delay runs through the cron tick, not inline', async () => {
  await newFlow('A', { graph: graphOf([n('a', 'message', { text: 'before' }), n('d', 'delay', { duration: 5, unit: 'minutes' }), n('b', 'message', { text: 'after' }), n('x', 'end')], [e('s', 'a'), e('a', 'd'), e('d', 'b'), e('b', 'x')]) });
  const v = visitor();
  await v.say('hi');
  assert.deepEqual((await v.bot()).map((m) => m.body), ['before']);
  const s = await v.session();
  assert.equal(s.status, 'waiting_delay');
  assert.ok(new Date(s.resumeAt) > new Date());
  await v.say('hello?');
  assert.equal((await v.bot()).length, 1, 'inbound during a delay does not skip it');
  assert.equal((await F.processDue({ now: new Date() })).resumed, 0);
  assert.equal((await F.processDue({ now: new Date(Date.now() + 6 * 60000) })).resumed, 1);
  assert.deepEqual((await v.bot()).map((m) => m.body), ['before', 'after']);
  assert.equal((await v.session()).status, 'completed');
  assert.equal((await v.conv()).metadata?.automation, undefined);
  await clearFlows();
});

test('session timeout, stop and menu keywords, loop guard', async () => {
  const f = await newFlow('A', { settings: { timeoutMinutes: 10 }, graph: graphOf([n('q', 'question', { text: 'Name?', variable: 'a' }), n('x', 'end', { text: 'bye' })], [e('s', 'q'), e('q', 'x')]) });
  let v = visitor();
  await v.say('hi');
  await db(F.UID.session).update({ where: { id: (await v.session()).id }, data: { lastActivityAt: new Date(Date.now() - 3600000) } });
  await v.say('too late');
  const sessions = await db(F.UID.session).findMany({ where: { conversation: v.convId }, orderBy: { id: 'asc' } });
  assert.equal(sessions[0].status, 'expired');
  assert.equal(sessions[0].endedReason, 'timeout');
  v = visitor();
  await v.say('hi');
  await v.say('stop');
  assert.equal((await v.session()).status, 'stopped');
  assert.equal((await v.conv()).metadata?.automation, undefined);
  v = visitor();
  await v.say('hi');
  await v.say('Asha');
  await F.unpublish(ids.orgA, f.id);
  assert.equal((await db(F.UID.session).count({ where: { organization: ids.orgA, status: { $in: ['active', 'waiting_input'] } } })), 0);
  await clearFlows();
  await newFlow('A', { graph: graphOf([n('a', 'message', { text: 'a' }), n('b', 'message', { text: 'b' })], [e('s', 'a'), e('a', 'b'), e('b', 'a')]) });
  v = visitor();
  await v.say('hi');
  assert.equal((await v.session()).endedReason, 'loop_guard');
  assert.equal((await v.conv()).metadata.automation.handler, 'human');
  assert.ok((await v.bot()).length <= 27);
  await clearFlows();
});

test('api call node: SSRF guard blocks private hosts, public host succeeds with a stubbed fetch, secrets stay out of the log', async () => {
  F.deps.lookup = async () => [{ address: '93.184.216.34', family: 4 }];
  F.deps.fetch = async (url) => ({ status: 200, text: async () => JSON.stringify({ status: url.includes('good') ? 'shipped' : 'x' }) });
  const g = (url) => graphOf([n('a', 'api_call', { method: 'GET', url, headers: '{"Authorization":"Bearer TOPSECRET"}', saveAs: 'st', responsePath: 'status' }), n('ok', 'end', { text: 'S={{st}}' }), n('bad', 'end', { text: 'FAILED' })], [e('s', 'a'), e('a', 'ok'), e('a', 'bad', 'error')]);
  await newFlow('A', { graph: g('https://shop.test/good/1?key=TOPSECRET') });
  let v = visitor();
  await v.say('hi');
  assert.equal((await v.last()).body, 'S=shipped');
  await clearFlows();
  await newFlow('A', { graph: g('http://127.0.0.1:1337/internal') });
  F.deps.lookup = undefined;
  v = visitor();
  await v.say('hi');
  assert.equal((await v.last()).body, 'FAILED');
  const steps = await db(F.UID.step).findMany({ where: { organization: ids.orgA } });
  assert.ok(!JSON.stringify(steps).includes('TOPSECRET'));
  await clearFlows();
});

test('dry run has no side effects and returns a transcript', async () => {
  const t = require('../../src/utils/connect-flows/templates').byKey('lead_qualification');
  const counts = async () => [await db(I.UID.message).count({}), await db('api::contact.contact').count({}), await db('api::lead-company.lead-company').count({}), await db('api::deal.deal').count({}), await db(F.UID.session).count({}), await db(I.UID.conversation).count({})];
  const before = await counts();
  const r = await asA('POST', '/connect-flow/test', { graph: t.graph });
  assert.equal(r.status, 200);
  let st = r.body.data.state;
  let transcript = [...r.body.data.transcript];
  for (const input of [{ text: 'Dry Run' }, { text: 'd@r.in' }, { text: 'DryCo' }, { payload: 'crm', text: 'CRM' }, { text: '90000' }]) {
    const x = (await asA('POST', '/connect-flow/test', { graph: t.graph, state: st, input })).body.data;
    st = x.state; transcript = transcript.concat(x.transcript);
  }
  const notes = transcript.map((x) => x.note || '').join('|');
  assert.match(notes, /Would save "Dry Run" to contact fullName/);
  assert.match(notes, /Would create a lead and deal/);
  assert.equal(st.status, 'handoff');
  assert.deepEqual(await counts(), before);
  assert.equal((await asA('POST', '/connect-flow/test', { graph: { nodes: [] } })).body.data.problems.length, 1);
});

test('tenant isolation and roles', async () => {
  const f = await newFlow('A', { name: 'Only A', trigger: { type: 'first_message', config: {} }, graph: graphOf([n('m', 'message', { text: 'A-bot' }), n('x', 'end')], [e('s', 'm'), e('m', 'x')]) });
  assert.equal((await raw('GET', '/connect-flow/flows')).status, 401);
  assert.equal((await asB('GET', `/connect-flow/flows/${f.id}`)).status, 404);
  assert.equal((await asB('PUT', `/connect-flow/flows/${f.id}`, { name: 'x' })).status, 404);
  assert.equal((await asB('POST', `/connect-flow/flows/${f.id}/publish`)).status, 404);
  assert.equal((await asB('POST', `/connect-flow/flows/${f.id}/unpublish`)).status, 404);
  assert.equal((await asB('DELETE', `/connect-flow/flows/${f.id}`)).status, 404);
  assert.equal((await asB('GET', `/connect-flow/flows/${f.id}/sessions`)).status, 404);
  assert.equal((await asB('GET', '/connect-flow/flows')).body.data.flows.length, 0);
  const v = visitor('B');
  await v.say('hi');
  assert.equal((await v.bot()).length, 0, "org B's visitors never trigger org A's flow");
  assert.equal(await db(F.UID.session).count({ where: { organization: ids.orgB } }), 0);
  const a = visitor('A');
  await a.say('hi');
  assert.equal((await a.last()).body, 'A-bot');
  assert.equal((await asA('GET', `/connect-flow/flows/${f.id}/sessions`)).body.data.length, 1);
  assert.equal((await asA('GET', '/connect-flow/fields')).status, 200);
  await clearFlows();
});
