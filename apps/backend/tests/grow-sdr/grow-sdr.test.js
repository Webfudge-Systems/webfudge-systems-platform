'use strict';

/**
 * Grow G12: AI SDR on WhatsApp. New lead -> reply in seconds (template when the window is closed) -> qualify with the org's
 * questions -> write lead fields -> G11 score -> G14 slots + meeting on the rep's calendar -> handoff with a summary.
 * Also: approval mode, working hours, human takeover, handoff rules, credits, plan gate, consent, tenant isolation.
 * Real Strapi on a throwaway SQLite DB. The Gupshup transport and the AI provider are the in-memory mocks: no network, no LLM.
 *   npm run test:grow-sdr   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-grow-sdr-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  GUPSHUP_TRANSPORT: 'mock', AI_ENABLED: 'true', AI_PROVIDER: 'mock', AI_EMBEDDINGS_PROVIDER: 'hash', GROW_SDR_AUTORUN: 'on', CONNECT_AI_AUTORUN: 'on',
});
delete process.env.REDIS_URL;
delete process.env.GUPSHUP_API_KEY;
delete process.env.VOYAGE_API_KEY;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

const sdr = () => require('../../src/utils/grow-sdr');
const L = () => require('../../src/utils/grow-sdr/logic');
const inbox = () => require('../../src/utils/connect-inbox');
const db = (uid) => app.db.query(uid);
const create = (uid, data) => app.entityService.create(uid, { data });
const RUN = 'api::crm-sdr.crm-sdr-run';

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
const as = (who, method, url, body) => api(method, url, { token: ids[`jwt${who}`], org: ids[`org${who === 'Other' ? 'B' : 'A'}`], body });

let phoneSeq = 0;
const newPhone = () => `+9198765${String(10000 + (phoneSeq += 1))}`;
const digits = (p) => p.replace(/\D/g, '');

/** A lead arrives through the shared capture helper (G7), exactly like Meta Lead Ads / website forms. */
async function captureLead(source = 'META_LEAD_ADS', extra = {}) {
  const phone = extra.phone || newPhone();
  const { ingestLead } = require('../../src/utils/lead-ingest');
  const r = await ingestLead(app, { orgId: ids.orgA, source, sourceLabel: source, lead: { fullName: extra.name || 'Asha Rao', phone, email: extra.email, companyName: extra.companyName } });
  return { ...r, phone };
}
const runOf = (leadId) => db(RUN).findOne({ where: { organization: ids.orgA, leadCompany: leadId }, orderBy: { id: 'desc' }, populate: { conversation: true } });
async function say(phone, body) {
  const ch = await db('api::connect.channel').findOne({ where: { id: ids.ch } });
  const r = await inbox().ingestInboundMessage({ org: { id: ids.orgA }, channel: ch, externalContactId: digits(phone), message: { type: 'text', body, providerMessageId: `in-${crypto.randomUUID()}`, phone, profileName: 'Asha Rao' } });
  await sdr().idle();
  await require('../../src/utils/connect-ai/agent').idle();
  await require('../../src/utils/connect-crm-sync').idle();
  return r;
}
const outbound = (convId) => db('api::connect.message').findMany({ where: { conversation: convId, direction: 'outbound' }, orderBy: { id: 'asc' } });
const lastOut = async (convId) => (await outbound(convId)).pop();
const activities = (leadId) => db('api::crm-activity.crm-activity').findMany({ where: { leadCompany: leadId }, orderBy: { id: 'asc' } });
const setSettings = (patch) => sdr().saveSettings(ids.orgA, patch);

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
  const sub = (org, a, planCode) => create('api::subscription.subscription', { organization: org, app: a.id, status: 'active', planCode, startDate: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 864e5), totalUsers: 5 });
  const mkOrg = async (key, plan) => {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `sdr-${key}-${Date.now()}` });
    await sub(org.id, connectApp, plan);
    await sub(org.id, crmApp, plan);
    return org.id;
  };
  ids.orgA = await mkOrg('a', 'professional'); // Business: crm.ai_sdr + 1000 AI credits
  ids.orgB = await mkOrg('b', 'free'); // Free: no AI SDR
  const member = async (key, orgId, role, perm) => {
    const u = await app.plugin('users-permissions').service('user').add({ username: `${key}${Date.now()}`, email: `${key.toLowerCase()}@sdr.test`, firstName: key, lastName: 'Rep', password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    ids[`user${key}`] = u.id;
    await addMember(app, { orgId, userId: u.id, role });
    if (perm) {
      const m = await db('api::organization-user.organization-user').findOne({ where: { organization: orgId, user: u.id } });
      await db('api::organization-user.organization-user').update({ where: { id: m.id }, data: { customPermissions: { crm: { modules: { leads: perm, settings: perm } } } } });
    }
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  };
  await member('A', ids.orgA, 'Admin');
  await member('Reader', ids.orgA, 'Member', { access: 'read' });
  await member('Other', ids.orgB, 'Admin');
  const credentials = { apiKey: 'gs_key_' + crypto.randomBytes(8).toString('hex'), appName: 'WfApp', sourceNumber: '919800000000', webhookSecret: 'whsec_x', signatureSecret: 'sig_x' };
  const ch = await create('api::connect.channel', { name: 'WA', type: 'whatsapp', provider: 'gupshup', externalId: '919800000000', status: 'active', organization: ids.orgA, ...inbox().credentialColumns(credentials, encryptCredentials) });
  ids.ch = ch.id;
  const tpl = await create('api::connect.wa-template', {
    organization: ids.orgA, channel: ch.id, name: 'sdr_welcome', category: 'utility', language: 'en', body: 'Hi {{1}}, thanks for your enquiry. Can we ask you a couple of quick questions here?',
    variableMapping: { 1: 'contact.firstName' }, provider: 'gupshup', providerTemplateId: 'tpl-sdr-1', status: 'approved',
  });
  ids.tpl = tpl.id;
  // the rep: owner of new leads (G5 fallback = org owner) and holder of the booking page (G14)
  const owner = await db('api::organization-user.organization-user').findOne({ where: { organization: ids.orgA, user: ids.userA } });
  assert.ok(owner);
  const everyDay = [['00:00', '23:30']];
  await create('api::crm-cadence.crm-booking-page', {
    slug: `rep-a-${Date.now()}`, enabled: true, title: 'Intro call', durationMinutes: 30, minNoticeMinutes: 0, daysAhead: 7, timezone: 'Asia/Kolkata',
    availability: { sun: everyDay, mon: everyDay, tue: everyDay, wed: everyDay, thu: everyDay, fri: everyDay, sat: everyDay }, user: ids.userA, organization: ids.orgA,
  });
  await sdr().saveSettings(ids.orgA, { enabled: true, businessName: 'Acme Realty', openerTemplateId: ids.tpl });
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

// ---- pure logic -------------------------------------------------------------------------------
test('logic: money, slot picks, working hours, handoff words, summary', () => {
  const l = L();
  assert.equal(l.parseMoney('5 lakh'), 500000);
  assert.equal(l.parseMoney('around ₹2,00,000'), 200000);
  assert.equal(l.parseMoney('50k'), 50000);
  assert.equal(l.parseMoney('1.5 cr'), 15000000);
  assert.equal(l.parseMoney('not sure'), null);
  assert.equal(l.parseSlotPick('2', 3), 2);
  assert.equal(l.parseSlotPick('option 3', 3), 3);
  assert.equal(l.parseSlotPick('4', 3), 0);
  assert.equal(l.parseSlotPick('Tuesday works', 3), 0);
  assert.ok(l.wantsHuman('can I talk to a real person?'));
  assert.ok(l.wantsHuman('please escalate this', ['escalate']));
  assert.ok(!l.wantsHuman('my budget is 5 lakh'));
  assert.ok(l.wantsStop('STOP'));
  const hours = { enabled: true, timezone: 'Asia/Kolkata', days: [1, 2, 3, 4, 5], start: '09:00', end: '19:00' };
  assert.equal(l.nextOpen(hours, new Date('2026-12-12T20:00:00Z')).toISOString(), '2026-12-14T03:30:00.000Z'); // Saturday night -> Monday 09:00 IST
  const inside = new Date('2026-12-14T05:00:00Z');
  assert.equal(l.nextOpen(hours, inside).getTime(), inside.getTime());
  assert.deepEqual(l.pickSlots(['2026-12-14T04:00:00.000Z', '2026-12-14T05:00:00.000Z', '2026-12-15T04:00:00.000Z'], 2), ['2026-12-14T04:00:00.000Z', '2026-12-15T04:00:00.000Z']);
  const s = l.buildSummary({ lead: { companyName: 'Asha' }, answers: { budget: { value: '5 lakh' } }, questions: [{ key: 'budget', text: 'Budget?' }, { key: 'need', text: 'Need?' }], reason: 'requested_human' });
  assert.match(s, /Budget\? 5 lakh/);
  assert.match(s, /Still unanswered/);
});

test('settings: questions are cleaned, fields whitelisted, bounds enforced', () => {
  const { cleanSettings } = sdr().settings;
  const s = cleanSettings({ questions: [{ text: '<b>Budget?</b>', field: 'dealValue' }, { text: 'Hack', field: 'password' }, { text: '' }, { key: 'x', text: 'Own field', field: 'custom:floor_plan', required: false }], handoff: { minConfidence: 5, maxTurns: 1000 } });
  assert.equal(s.questions.length, 3);
  assert.equal(s.questions[0].text, 'bBudget?/b');
  assert.equal(s.questions[1].field, '', 'unknown fields are dropped');
  assert.equal(s.questions[2].field, 'custom:floor_plan');
  assert.equal(s.handoff.minConfidence, 0.95);
  assert.equal(s.handoff.maxTurns, 50);
  assert.equal(s.mode, 'auto');
});

// ---- API: plan gate, RBAC, tenant -------------------------------------------------------------
test('API: signed-in only, plan gate on enabling, RBAC, settings round trip', async () => {
  assert.equal((await api('GET', '/crm-sdr/settings')).status, 401);
  const free = await api('PUT', '/crm-sdr/settings', { token: ids.jwtOther, org: ids.orgB, body: { enabled: true } });
  assert.equal(free.status, 402, 'Free plan cannot enable the AI SDR');
  assert.equal(free.body.error.details.code, 'PLAN_FEATURE_REQUIRED');
  assert.equal((await api('PUT', '/crm-sdr/settings', { token: ids.jwtOther, org: ids.orgB, body: { enabled: false, businessName: 'B Co' } })).status, 200, 'turning it off or editing is never blocked');
  assert.equal((await as('Reader', 'PUT', '/crm-sdr/settings', { businessName: 'x' })).status, 403, 'read-only member cannot change settings');
  const got = await as('A', 'GET', '/crm-sdr/settings');
  assert.equal(got.status, 200);
  assert.equal(got.body.data.enabled, true);
  assert.equal(got.body.meta.planIncluded, true);
  assert.equal(got.body.meta.templates[0].name, 'sdr_welcome');
  assert.ok(got.body.meta.bookers.length >= 1);
  const put = await as('A', 'PUT', '/crm-sdr/settings', { questions: [{ key: 'need', text: 'What do you need?', field: 'requirementSummary' }, { key: 'budget', text: 'Budget range?', field: 'dealValue' }, { key: 'timeline', text: 'When to start?', field: 'expectedTimeline' }] });
  assert.equal(put.status, 200);
  assert.equal(put.body.data.questions.length, 3);
  assert.equal(put.body.data.businessName, 'Acme Realty', 'a patch keeps the other settings');
});

// ---- the main path ----------------------------------------------------------------------------
test('new Meta lead: WhatsApp template within 60s, qualifies, writes fields, scores, books the rep, hands off', async () => {
  const t0 = Date.now();
  const lead = await captureLead('META_LEAD_ADS');
  assert.equal(lead.status, 'created');
  await sdr().idle();
  const run = await runOf(lead.leadCompanyId);
  assert.ok(run, 'a run was created by the capture hook');
  assert.equal(run.status, 'awaiting_reply');
  assert.ok(run.firstReplyMs < 60000 && Date.now() - t0 < 60000, `first reply took ${run.firstReplyMs}ms`);
  const conv = run.conversation.id;
  const first = await lastOut(conv);
  assert.equal(first.type, 'template', 'the 24h window is closed, so the opener is the approved template');
  assert.equal(first.sender, 'ai');
  assert.equal(first.aiMeta.sdr, true);
  assert.match(first.body, /Hi Asha/);
  const wa = require('../../src/utils/connect-whatsapp');
  await wa.retryDue();
  assert.ok(['sent', 'queued'].includes((await db('api::connect.message').findOne({ where: { id: first.id } })).status));
  assert.equal(require('../../src/utils/connect-whatsapp/gupshup').getTransport().calls.length > 0, true, 'sent through the mock transport');

  // the lead answers: the window opens and the agent asks the first configured question
  await say(lead.phone, 'Hi, yes please');
  let out = await lastOut(conv);
  assert.equal(out.type, 'text');
  assert.match(out.body, /What do you need\?/);
  assert.equal((await runOf(lead.leadCompanyId)).status, 'qualifying');
  assert.equal((await db('api::connect.conversation').findOne({ where: { id: conv } })).metadata.automation.handler, 'sdr', 'C14 and C13 stay out while the SDR owns the chat');

  await say(lead.phone, '3BHK flat near Whitefield');
  out = await lastOut(conv);
  assert.match(out.body, /Budget range\?/);
  await say(lead.phone, '85 lakh');
  assert.match((await lastOut(conv)).body, /When to start\?/);
  assert.equal(Number((await db('api::lead-company.lead-company').findOne({ where: { id: lead.leadCompanyId } })).dealValue), 8500000, 'budget written to dealValue');
  await say(lead.phone, 'next month');

  const afterQ = await db('api::lead-company.lead-company').findOne({ where: { id: lead.leadCompanyId } });
  assert.match(afterQ.requirementSummary, /3BHK/);
  assert.equal(afterQ.expectedTimeline, 'next month');
  assert.ok(afterQ.aiScore != null, 'G11 scored the lead');
  const offer = await lastOut(conv);
  assert.match(offer.body, /Which time works/);
  assert.match(offer.body, /1\. /);
  const mid = await runOf(lead.leadCompanyId);
  assert.equal(mid.status, 'booking');
  assert.equal(mid.state.offered.length, 3);

  await say(lead.phone, '2');
  const done = await runOf(lead.leadCompanyId);
  assert.equal(done.status, 'booked');
  const meeting = await db('api::meeting.meeting').findOne({ where: { id: done.state.meetingId }, populate: { assignedTo: true, leadCompany: true } });
  assert.equal(new Date(meeting.startTime).toISOString(), mid.state.offered[1], 'the picked slot is on the rep calendar');
  assert.equal(meeting.assignedTo.id, ids.userA);
  assert.equal(meeting.leadCompany.id, lead.leadCompanyId);
  assert.match((await lastOut(conv)).body, /is booked for/);

  const c = await db('api::connect.conversation').findOne({ where: { id: conv } });
  assert.equal(c.metadata.automation.handler, 'human', 'handed to a person');
  assert.equal(c.metadata.automation.handoff.by, 'sdr');
  const note = await db('api::connect.note').findOne({ where: { conversation: conv } });
  assert.match(note.body, /AI SDR handoff/);
  assert.match(note.body, /85 lakh/);
  assert.match(note.body, /Booked:/);

  const acts = (await activities(lead.leadCompanyId)).map((a) => a.summary);
  assert.ok(acts.some((s) => /AI SDR: Replied on WhatsApp/.test(s)), 'timeline: first reply');
  assert.ok(acts.some((s) => /AI SDR: Saved "Budget range\?" to Expected deal value/.test(s)), 'timeline: field written');
  assert.ok(acts.some((s) => /AI SDR: Scored the lead/.test(s)), 'timeline: score');
  assert.ok(acts.some((s) => /AI SDR: Meeting booked/.test(s)), 'timeline: handoff');
  assert.ok(acts.some((s) => /WhatsApp/.test(s) && /Asha|85 lakh|Hi/.test(s)), 'C9 logs the chat itself on the timeline');

  // after handoff the SDR is out of the way
  const before = (await outbound(conv)).length;
  await say(lead.phone, 'Thanks!');
  assert.equal((await outbound(conv)).length, before, 'no AI reply after handoff');
  const credits = await db('api::ai.ai-usage').findMany({ where: { organization: ids.orgA, feature: 'grow.sdr' } });
  assert.ok(credits.length >= 3, 'every model call is metered as grow.sdr');
  const view = await as('A', 'GET', `/crm-sdr/leads/${lead.leadCompanyId}`);
  assert.equal(view.body.data.run.status, 'booked');
  assert.ok(view.body.data.events.length >= 5);
  const ov = await as('A', 'GET', '/crm-sdr/overview');
  assert.ok(ov.body.data.totals.booked >= 1);
  assert.equal(ov.body.data.within60s, 100);
  ids.bookedLead = lead.leadCompanyId;
});

test('the same lead captured again does not start a second run', async () => {
  const before = await db(RUN).count({ where: { organization: ids.orgA } });
  const dup = await require('../../src/utils/lead-ingest').ingestLead(app, { orgId: ids.orgA, source: 'META_LEAD_ADS', lead: { fullName: 'Asha Rao', phone: (await db('api::lead-company.lead-company').findOne({ where: { id: ids.bookedLead } })).phone } });
  assert.equal(dup.status, 'merged');
  await sdr().idle();
  assert.equal(await db(RUN).count({ where: { organization: ids.orgA } }), before);
});

test('a chat that already has the window open gets a free-form opener with the first question', async () => {
  const phone = newPhone();
  const lead = await create('api::lead-company.lead-company', { organization: ids.orgA, companyName: 'Window Co', phone, source: 'FACEBOOK_AD' });
  await say(phone, 'hello, saw your ad'); // opens the 24h window; creates the contact
  const r = await sdr().trigger({ orgId: ids.orgA, leadCompanyId: lead.id, manual: true });
  assert.equal(r.action, 'opened');
  const run = await runOf(lead.id);
  assert.equal(run.status, 'qualifying');
  const out = await lastOut(run.conversation.id);
  assert.equal(out.type, 'text');
  assert.match(out.body, /Acme Realty/);
  assert.match(out.body, /What do you need\?/);
});

test('handoff on request: a person is asked for, summary note, chat goes to the owner, AI stays silent', async () => {
  const lead = await captureLead();
  await sdr().idle();
  const conv = (await runOf(lead.leadCompanyId)).conversation.id;
  await say(lead.phone, 'ok');
  await say(lead.phone, 'Can I talk to a real person please?');
  const run = await runOf(lead.leadCompanyId);
  assert.equal(run.status, 'handed_off');
  assert.equal(run.reason, 'requested_human');
  assert.match((await db('api::connect.note').findOne({ where: { conversation: conv } })).body, /asked to talk to a person/);
  assert.equal((await db('api::connect.conversation').findOne({ where: { id: conv } })).status, 'pending');
  const n = (await outbound(conv)).length;
  await say(lead.phone, 'hello??');
  assert.equal((await outbound(conv)).length, n);
});

test('handoff when unsure: two messages the model cannot read', async () => {
  const lead = await captureLead();
  await sdr().idle();
  await say(lead.phone, 'hi');
  await say(lead.phone, 'asdf qwerty');
  assert.equal((await runOf(lead.leadCompanyId)).status, 'qualifying', 'one unclear message is tolerated');
  await say(lead.phone, 'qwerty asdf');
  const run = await runOf(lead.leadCompanyId);
  assert.equal(run.status, 'handed_off');
  assert.equal(run.reason, 'unsure');
});

test('C14 knowledge base: a covered question is answered and the questions continue; an uncovered one goes to a person', async () => {
  const kb = await as('A', 'POST', '/connect-ai/sources', { kind: 'faq', title: 'What are your office hours?', answer: 'We are open Monday to Saturday, 10am to 7pm.' });
  assert.equal(kb.status, 201, JSON.stringify(kb.body));
  const a = await captureLead();
  await sdr().idle();
  const convA = (await runOf(a.leadCompanyId)).conversation.id;
  await say(a.phone, 'yes');
  await say(a.phone, 'What are your office hours?');
  const reply = await lastOut(convA);
  assert.match(reply.body, /Monday to Saturday/);
  assert.match(reply.body, /What do you need\?/, 'goes back to the qualifying question');
  assert.equal((await runOf(a.leadCompanyId)).status, 'qualifying');

  const b = await captureLead();
  await sdr().idle();
  await say(b.phone, 'yes');
  await say(b.phone, 'Do you offer free parking at the office?');
  const run = await runOf(b.leadCompanyId);
  assert.equal(run.status, 'handed_off');
  assert.equal(run.reason, 'question_needs_human', 'no knowledge source covers it');
});

test('a person taking over stops the SDR for good (handler flip and manual reply)', async () => {
  const a = await captureLead();
  await sdr().idle();
  const convA = (await runOf(a.leadCompanyId)).conversation.id;
  await require('../../src/utils/connect-ai/agent').setHandler(ids.orgA, convA, 'human');
  const n = (await outbound(convA)).length;
  await say(a.phone, 'hello?');
  assert.equal((await runOf(a.leadCompanyId)).status, 'stopped');
  assert.equal((await runOf(a.leadCompanyId)).reason, 'human_takeover');
  assert.equal((await outbound(convA)).length, n);

  const b = await captureLead();
  await sdr().idle();
  const convB = (await runOf(b.leadCompanyId)).conversation.id;
  await say(b.phone, 'hi');
  await db('api::connect.message').create({ data: { organization: ids.orgA, conversation: convB, channel: ids.ch, direction: 'outbound', type: 'text', body: 'Hi, this is the rep', status: 'sent', sentBy: ids.userA, sentAt: new Date() } });
  const m = (await outbound(convB)).length;
  await say(b.phone, 'great, call me tomorrow');
  assert.equal((await runOf(b.leadCompanyId)).reason, 'human_takeover');
  assert.equal((await outbound(convB)).length, m);
});

test('STOP from the lead ends the run and sends nothing', async () => {
  const lead = await captureLead();
  await sdr().idle();
  const conv = (await runOf(lead.leadCompanyId)).conversation.id;
  const n = (await outbound(conv)).length;
  await say(lead.phone, 'STOP');
  const run = await runOf(lead.leadCompanyId);
  assert.equal(run.status, 'stopped');
  assert.equal(run.reason, 'opted_out');
  assert.equal((await outbound(conv)).length, n);
  assert.equal((await db('api::connect.conversation').findOne({ where: { id: conv } })).metadata.automation?.handler ?? null, null, 'chat released');
});

test('rules that skip a lead: chat sources, no phone, plan, disabled, AI off, Internal mode', async () => {
  const before = await db(RUN).count({ where: { organization: ids.orgA } });
  await captureLead('WHATSAPP');
  await captureLead('BOOKING_PAGE');
  await sdr().idle();
  assert.equal(await db(RUN).count({ where: { organization: ids.orgA } }), before, 'leads that already came through a chat are skipped');

  const noPhone = await create('api::lead-company.lead-company', { organization: ids.orgA, companyName: 'No Phone Ltd', email: 'x@nophone.test', source: 'META_LEAD_ADS' });
  assert.equal((await sdr().trigger({ orgId: ids.orgA, leadCompanyId: noPhone.id })).skipped, 'no_phone');

  const lb = await create('api::lead-company.lead-company', { organization: ids.orgB, companyName: 'B Lead', phone: newPhone(), source: 'META_LEAD_ADS' });
  assert.equal((await sdr().trigger({ orgId: ids.orgB, leadCompanyId: lb.id })).skipped, 'plan');

  await setSettings({ enabled: false });
  assert.equal((await captureLead()) && (await sdr().idle()), undefined);
  assert.equal(await db(RUN).count({ where: { organization: ids.orgA } }), before, 'disabled: nothing happens');
  await setSettings({ enabled: true });

  process.env.AI_ENABLED = 'false';
  const lc = await create('api::lead-company.lead-company', { organization: ids.orgA, companyName: 'AI Off', phone: newPhone(), source: 'META_LEAD_ADS' });
  assert.equal((await sdr().trigger({ orgId: ids.orgA, leadCompanyId: lc.id })).skipped, 'ai_unavailable');
  process.env.AI_ENABLED = 'true';

  process.env.PLATFORM_MODE = 'internal';
  assert.equal((await sdr().trigger({ orgId: ids.orgA, leadCompanyId: lc.id })).skipped, 'internal');
  assert.equal(sdr().onLeadCreated(app, { orgId: ids.orgA, leadCompanyId: lc.id }), null, 'Internal: the capture hook is a no-op');
  process.env.PLATFORM_MODE = 'saas';
});

test('a lead from Find leads never gets a message, also by hand, until they come in themselves', async () => {
  const lead = await captureLead('PROSPECTING');
  await sdr().idle();
  assert.equal(await runOf(lead.leadCompanyId), null);
  for (const manual of [false, true]) assert.equal((await sdr().trigger({ orgId: ids.orgA, leadCompanyId: lead.leadCompanyId, manual })).skipped, 'prospect');
  const again = await captureLead('WEBSITE', { phone: lead.phone });
  assert.equal(again.leadCompanyId, lead.leadCompanyId);
  assert.equal((await sdr().trigger({ orgId: ids.orgA, leadCompanyId: lead.leadCompanyId })).skipped, 'prospect', 'still never automatic');
  assert.ok((await sdr().trigger({ orgId: ids.orgA, leadCompanyId: lead.leadCompanyId, manual: true })).runId, 'a person may start it now');
});

test('source allow-list: only the chosen sources start a run', async () => {
  await setSettings({ sources: ['WEBSITE_FORM'] });
  const before = await db(RUN).count({ where: { organization: ids.orgA } });
  await captureLead('META_LEAD_ADS');
  await sdr().idle();
  assert.equal(await db(RUN).count({ where: { organization: ids.orgA } }), before);
  const ok = await captureLead('WEBSITE_FORM');
  await sdr().idle();
  assert.ok(await runOf(ok.leadCompanyId));
  await setSettings({ sources: [] });
});

test('working hours: a lead after hours is scheduled, the cron sweep starts it when the hours open', async () => {
  await setSettings({ hours: { enabled: true, timezone: 'Asia/Kolkata', days: [], start: '09:00', end: '10:00' } }); // no open day = always closed
  const lead = await captureLead();
  await sdr().idle();
  let run = await runOf(lead.leadCompanyId);
  assert.equal(run.status, 'scheduled');
  assert.ok(new Date(run.dueAt) > new Date());
  assert.equal(await db('api::connect.message').count({ where: { organization: ids.orgA, direction: 'outbound', body: { $contains: 'Hi Asha' }, conversation: { contact: { phone: lead.phone } } } }), 0);
  assert.ok((await activities(lead.leadCompanyId)).some((a) => /AI SDR: Scheduled/.test(a.summary)));
  await db(RUN).update({ where: { id: run.id }, data: { dueAt: new Date(Date.now() - 1000) } });
  const r = await sdr().sweep();
  assert.equal(r.started >= 1, true);
  run = await runOf(lead.leadCompanyId);
  assert.equal(run.status, 'awaiting_reply');
  await setSettings({ hours: { enabled: false } });
});

test('approval mode: nothing is sent until a person approves; rejecting hands the chat over', async () => {
  await setSettings({ mode: 'approval' });
  const lead = await captureLead();
  await sdr().idle();
  let run = await runOf(lead.leadCompanyId);
  assert.equal(run.status, 'waiting_approval');
  assert.equal((await outbound(run.conversation.id)).length, 0, 'no outbound message before approval');
  assert.equal(run.state.pending.kind, 'opener');
  assert.equal((await as('Reader', 'POST', `/crm-sdr/runs/${run.id}/approve`)).status, 403);
  assert.equal((await as('Other', 'POST', `/crm-sdr/runs/${run.id}/approve`)).status, 404, 'another org cannot approve it');
  const ok = await as('A', 'POST', `/crm-sdr/runs/${run.id}/approve`);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  run = await runOf(lead.leadCompanyId);
  assert.equal(run.status, 'awaiting_reply');
  assert.equal((await outbound(run.conversation.id)).length, 1);
  assert.equal((await as('A', 'POST', `/crm-sdr/runs/${run.id}/approve`)).status, 409, 'nothing left to approve');

  await say(lead.phone, 'yes');
  run = await runOf(lead.leadCompanyId);
  assert.equal(run.status, 'waiting_approval', 'the next question also waits');
  assert.equal(run.state.pending.kind, 'question');
  assert.equal((await outbound(run.conversation.id)).length, 1);
  assert.equal((await as('A', 'POST', `/crm-sdr/runs/${run.id}/reject`)).status, 200);
  run = await runOf(lead.leadCompanyId);
  assert.equal(run.status, 'handed_off');
  assert.equal((await outbound(run.conversation.id)).length, 1, 'rejected message never sent');
  await setSettings({ mode: 'auto' });
});

test('credits: when the month is used up the SDR hands off instead of calling the model', async () => {
  const lead = await captureLead();
  await sdr().idle();
  const { currentPeriod } = require('../../src/utils/ai');
  await create('api::ai.ai-usage', { organization: ids.orgA, orgKey: ids.orgA, period: currentPeriod().period, feature: 'grow.sdr', app: 'crm', credits: 100000, status: 'ok' });
  await say(lead.phone, 'yes');
  const run = await runOf(lead.leadCompanyId);
  assert.equal(run.status, 'handed_off');
  assert.equal(run.reason, 'credits_exhausted');
  await db('api::ai.ai-usage').deleteMany({ where: { organization: ids.orgA, credits: 100000 } });
});

test('consent: an opted-out contact is never messaged', async () => {
  const phone = newPhone();
  const { contact } = await inbox().matchOrCreateContact({ orgId: ids.orgA, channelType: 'whatsapp', externalContactId: digits(phone), profileName: 'Opted Out' });
  await require('../../src/utils/connect-consent').setConsent({ orgId: ids.orgA, contactId: contact.id, channelType: 'whatsapp', status: 'opted_out', source: 'test' });
  const lead = await captureLead('META_LEAD_ADS', { phone, name: 'Opted Out' });
  await sdr().idle();
  const run = await runOf(lead.leadCompanyId);
  assert.equal(run.status, 'stopped');
  assert.equal(run.reason, 'consent_blocked');
});

test('tenant isolation: another org cannot read, start or stop this org\'s runs', async () => {
  assert.equal((await as('Other', 'GET', `/crm-sdr/leads/${ids.bookedLead}`)).status, 404);
  assert.equal((await as('Other', 'POST', `/crm-sdr/leads/${ids.bookedLead}/start`)).status, 402, 'plan gate first on a Free org');
  const run = await runOf(ids.bookedLead);
  assert.equal((await as('Other', 'POST', `/crm-sdr/runs/${run.id}/stop`)).status, 404);
  const ov = await api('GET', '/crm-sdr/overview', { token: ids.jwtOther, org: ids.orgB });
  assert.equal(ov.status, 200);
  assert.equal(ov.body.data.totals.runs, 0);
});

test('manual start from the lead, then stop by hand', async () => {
  const phone = newPhone();
  const lead = await create('api::lead-company.lead-company', { organization: ids.orgA, companyName: 'Manual Co', phone, source: 'REFERRAL' });
  const start = await as('A', 'POST', `/crm-sdr/leads/${lead.id}/start`);
  assert.equal(start.status, 201, JSON.stringify(start.body));
  assert.ok(['awaiting_reply', 'qualifying'].includes(start.body.data.run.status));
  assert.equal((await as('A', 'POST', `/crm-sdr/leads/${lead.id}/start`)).status, 409, 'already running');
  const stop = await as('A', 'POST', `/crm-sdr/runs/${start.body.data.run.id}/stop`);
  assert.equal(stop.status, 200);
  assert.equal((await runOf(lead.id)).status, 'stopped');
});
