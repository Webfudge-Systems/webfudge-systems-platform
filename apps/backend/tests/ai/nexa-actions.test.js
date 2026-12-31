'use strict';

/** Nexa's wider abilities: edits, bulk leads, deals, meetings, notes, projects, tasks, automations, chats, and what each role may do. */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-nexa-${process.pid}-${Date.now()}.db`;
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL, JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('hex'), CACHE_API_ENABLED: 'false', AI_ENABLED: 'true', AI_PROVIDER: 'mock', AI_ASSISTANT_MAX_PENDING: '200',
});
for (const k of ['RESEND_API_KEY', 'REDIS_URL', 'ANTHROPIC_API_KEY']) delete process.env[k];

let app;
let base;
let registry;
const ids = {};
const LEAD = 'api::lead-company.lead-company';
const TASK = 'api::task.task';
const realLog = console.log;
console.log = (...a) => { if (process.env.TEST_VERBOSE) realLog(...a); };

const create = (uid, data) => app.entityService.create(uid, { data });
const get = (uid, id, populate) => app.entityService.findOne(uid, id, { populate });
const count = (uid, filters) => app.entityService.count(uid, { filters });

async function ctxFor(key) {
  const { membershipSummary } = require('../../src/utils/rbac');
  const user = await get('plugin::users-permissions.user', ids[`user${key}`]);
  const [m] = await app.entityService.findMany('api::organization-user.organization-user', { filters: { user: user.id, isActive: true }, populate: { role: true, organization: true }, limit: 1 });
  const s = membershipSummary(m);
  return { state: { user, orgId: m.organization.id, orgRole: s.role, orgRoleCode: s.roleCode, orgRoleDetails: m.role, orgMembership: m, orgPermissions: s.permissions, effectivePermissions: s.permissions } };
}

/** What the tool loop does: only tools this user may use, errors as readable results. */
async function run(key, name, input) {
  const ctx = await ctxFor(key);
  const tool = (await registry.toolsForUser(app, ctx)).find((t) => t.key === name);
  if (!tool) return { hidden: true };
  try {
    return await tool.run({ strapi: app, ctx, orgId: ctx.state.orgId, user: ctx.state.user, timeZone: 'Asia/Kolkata', conversationId: 'c1' }, input);
  } catch (err) {
    return { error: err.message, status: err.status };
  }
}
async function press(key, verb, id) {
  const res = await fetch(`${base}/api/ai/actions/${id}/${verb}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ids[`jwt${key}`]}`, 'X-Organization-Id': String((await ctxFor(key)).state.orgId) }, body: '{}' });
  return { status: res.status, body: await res.json().catch(() => null) };
}
/** Propose, check nothing happened by itself, confirm. */
async function doIt(key, name, input) {
  const p = await run(key, name, input);
  assert.equal(p.status, 'awaiting_confirmation', `${name}: ${JSON.stringify(p)}`);
  const res = await press(key, 'approve', p.proposalId);
  assert.equal(res.status, 200, `${name}: ${JSON.stringify(res.body)}`);
  return { ...p, result: res.body.data.result, action: res.body.data };
}
const undo = async (key, p) => { const r = await press(key, 'undo', p.proposalId); assert.equal(r.status, 200, JSON.stringify(r.body)); };

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  const { createMockProvider } = require('@webfudge/ai');
  require('../../src/utils/ai').setProvider(createMockProvider({ respond: require('../../src/utils/ai/mock-responder').mockRespond }));
  registry = require('../../src/utils/ai/assistant/tools');
  const { addMember } = require('../../src/utils/saas-org');
  for (const o of ['A', 'B']) {
    ids[`org${o}`] = (await create('api::organization.organization', { name: `Org ${o}`, slug: `nexa-${o.toLowerCase()}-${Date.now()}` })).id;
    for (const [slug, planCode] of [['crm', 'standard'], ['pm', 'professional'], ['connect', 'professional']]) {
      const [row] = await app.entityService.findMany('api::app.app', { filters: { slug }, limit: 1 });
      await create('api::subscription.subscription', { organization: ids[`org${o}`], app: row.id, status: 'active', planCode, startDate: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 864e5), totalUsers: 5 });
    }
  }
  for (const [key, org, role] of [['A', 'A', 'Admin'], ['M', 'A', 'Member'], ['B', 'B', 'Admin']]) {
    const u = await app.plugin('users-permissions').service('user').add({ username: `nexa${key}${Date.now()}`, firstName: { A: 'Asha', M: 'Mihir', B: 'Bina' }[key], email: `nexa-${key.toLowerCase()}@team.test`, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: ids[`org${org}`], userId: u.id, role });
    ids[`user${key}`] = u.id;
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  ids.lead = (await create(LEAD, { organization: ids.orgA, companyName: 'Acme Steel', status: 'NEW', city: 'Pune', email: 'buy@acme.test', assignedTo: ids.userA })).id;
  ids.leadB = (await create(LEAD, { organization: ids.orgB, companyName: 'Initech', status: 'NEW' })).id;
  ids.channel = (await create('api::connect.channel', { organization: ids.orgA, type: 'webchat', provider: 'none', status: 'active', name: 'Site chat' })).id;
  ids.contact = (await create('api::contact.contact', { organization: ids.orgA, firstName: 'Priya', lastName: 'Nair', email: 'priya@nair.test', phone: '+919000011111' })).id;
  ids.chat = (await create('api::connect.conversation', { organization: ids.orgA, channel: ids.channel, contact: ids.contact, status: 'open', externalContactId: 'web-1', lastMessageAt: new Date(), lastMessagePreview: 'What does a website cost?' })).id;
  await create('api::connect.message', { organization: ids.orgA, conversation: ids.chat, channel: ids.channel, direction: 'inbound', type: 'text', body: 'What does a website cost?', sentAt: new Date() });
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-wal', '-shm', '-journal']) fs.rmSync(path.join(__dirname, '..', '..', DB_REL + s), { force: true });
});

test('update a lead: old and new on the card, saved on confirm, put back on undo', async () => {
  const p = await run('A', 'grow.update_lead', { leadId: ids.lead, status: 'contacted', city: 'Mumbai', ownerUserId: ids.userM });
  assert.deepEqual(p.preview.fields.map((f) => f.value), ['New → Contacted', 'Asha → Mihir', 'Pune → Mumbai']);
  assert.equal((await get(LEAD, ids.lead)).city, 'Pune', 'nothing before the click');
  assert.equal((await press('A', 'approve', p.proposalId)).status, 200);
  let row = await get(LEAD, ids.lead, { assignedTo: true });
  assert.deepEqual([row.status, row.city, row.assignedTo.id], ['CONTACTED', 'Mumbai', ids.userM]);
  await undo('A', p);
  row = await get(LEAD, ids.lead, { assignedTo: true });
  assert.deepEqual([row.status, row.city, row.assignedTo.id], ['NEW', 'Pune', ids.userA]);
  assert.match((await run('A', 'grow.update_lead', { leadId: ids.lead, status: 'nonsense' })).error, /status must be one of/);
  assert.equal((await run('A', 'grow.update_lead', { leadId: ids.leadB, city: 'X' })).status, 422, 'another organization stays out of reach');
});

test('many leads on one card: known emails are left out, undo removes them', async () => {
  const p = await doIt('A', 'grow.create_leads', { leads: [{ companyName: 'One', email: 'one@x.test' }, { companyName: 'Two' }, { companyName: 'Acme again', email: 'buy@acme.test' }] });
  assert.match(p.preview.warnings[0], /^1 already/);
  assert.equal(await count(LEAD, { companyName: { $in: ['One', 'Two', 'Acme again'] } }), 2);
  await undo('A', p);
  assert.equal(await count(LEAD, { companyName: { $in: ['One', 'Two'] } }), 0);
});

test('deal, meeting and note', async () => {
  const deal = await doIt('A', 'grow.create_deal', { name: 'Acme website', value: 250000, leadId: ids.lead });
  assert.ok(deal.preview.fields.some((f) => f.value === '2,50,000'));
  const won = await doIt('A', 'grow.update_deal', { dealId: deal.result.id, stage: 'won' });
  assert.equal((await get('api::deal.deal', deal.result.id)).stage, 'won');
  await undo('A', won);
  assert.equal((await get('api::deal.deal', deal.result.id)).stage, 'discovery');

  const meet = await doIt('A', 'grow.create_meeting', { title: 'Kickoff', date: '2030-01-07', time: '15:30', durationMinutes: 45, leadId: ids.lead });
  const row = await get('api::meeting.meeting', meet.result.id);
  assert.equal(new Date(row.startTime).toISOString(), '2030-01-07T10:00:00.000Z', '15:30 in India');
  assert.match((await run('A', 'grow.create_meeting', { title: 'X', date: '2030-01-07', time: '15:30' })).error, /lead or a client/);

  const note = await doIt('A', 'grow.add_note', { recordType: 'lead', recordId: ids.lead, note: 'They want to start in May.' });
  const seen = await run('A', 'grow.record_details', { recordType: 'lead', recordId: ids.lead });
  assert.ok(seen.recentActivity.some((a) => a.note === 'They want to start in May.'), JSON.stringify(seen));
  await undo('A', note);
});

test('a hiring plan becomes a project with tasks; tasks can be changed', async () => {
  const p = await doIt('A', 'work.create_project', { name: 'Hiring plan', tasks: [{ name: 'Write the job post', assigneeUserId: ids.userM, dueDate: '2030-02-01' }, { name: 'Shortlist' }] });
  assert.match(p.preview.summary, /with 2 tasks/);
  const found = await run('A', 'work.find_tasks', { projectId: p.result.id });
  assert.equal(found.total, 2);
  const task = found.tasks.find((t) => t.name === 'Write the job post');
  assert.equal(task.assignee, 'Mihir');
  const done = await doIt('A', 'work.update_task', { taskId: task.id, status: 'COMPLETED' });
  assert.equal((await get(TASK, task.id)).status, 'COMPLETED');
  await undo('A', done);
  assert.equal((await get(TASK, task.id)).status, 'SCHEDULED');
  assert.equal((await press('A', 'undo', p.proposalId)).status, 409, 'a project people worked in is kept');
  const fresh = await doIt('A', 'work.create_project', { name: 'Oops', tasks: [{ name: 'Oops task' }] });
  await undo('A', fresh);
  assert.equal(await count(TASK, { name: 'Oops task' }), 0);
});

test('automation from plain words: what was shown is what is saved; on, off and undo', async () => {
  const p = await run('A', 'grow.create_automation', { description: 'When a deal is won, create a task to send the invoice and tell the owner' });
  assert.equal(p.status, 'awaiting_confirmation', JSON.stringify(p));
  assert.equal(p.preview.fields[0].label, 'Starts when');
  assert.equal(await count('api::workflow.workflow', { organization: ids.orgA }), 0);
  const res = await press('A', 'approve', p.proposalId);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const id = res.body.data.result.id;
  const { latestVersion } = require('../../src/utils/workflows');
  const saved = (await latestVersion(app, await get('api::workflow.workflow', id))).graph;
  const shown = p.preview.fields.filter((f) => /^(Step|If)/.test(f.label)).map((f) => f.value);
  assert.deepEqual(saved.nodes.filter((n) => n.type !== 'trigger').map((n) => n.label), shown);
  const on = await run('A', 'grow.update_automation', { automationId: id, status: 'on' });
  if (on.status === 'awaiting_confirmation') {
    assert.equal((await press('A', 'approve', on.proposalId)).status, 200);
    assert.equal((await run('A', 'grow.automations', {})).automations[0].on, true);
    await undo('A', on);
  }
  assert.equal((await get('api::workflow.workflow', id)).status === 'active', false);
  await undo('A', p);
  assert.equal((await run('A', 'grow.automations', {})).total, 0);
});

test('chats: read, reply only on the click, never undoable, private to the organization', async () => {
  const list = await run('A', 'connect.chats', { search: 'priya' });
  assert.equal(list.chats[0].customer, 'Priya Nair', JSON.stringify(list));
  assert.equal((await run('A', 'connect.read_chat', { conversationId: ids.chat })).messages[0].text, 'What does a website cost?');
  const MSG = 'api::connect.message';
  const p = await run('A', 'connect.send_reply', { conversationId: ids.chat, message: 'Hi Priya, it depends on the pages. Can we talk tomorrow?' });
  assert.equal(p.preview.undoable, false);
  assert.equal(p.preview.verb, 'send');
  assert.equal(await count(MSG, { direction: 'outbound' }), 0);
  assert.equal((await press('A', 'approve', p.proposalId)).status, 200);
  assert.equal(await count(MSG, { direction: 'outbound' }), 1);
  assert.equal((await press('A', 'undo', p.proposalId)).status, 409);
  assert.equal((await run('B', 'connect.send_reply', { conversationId: ids.chat, message: 'hello' })).status, 422);
  const closed = await doIt('A', 'connect.update_chat', { conversationId: ids.chat, status: 'resolved' });
  await undo('A', closed);
  assert.equal((await get('api::connect.conversation', ids.chat)).status, 'open');
});

test('Nexa takes a chat over: from the card, and from an automation with a keyword', async () => {
  const agent = require('../../src/utils/connect-ai/agent');
  const W = require('../../src/utils/workflows');
  const MSG = 'api::connect.message';
  const auto = async () => agent.automationOf(await get('api::connect.conversation', ids.chat));
  const aiSent = () => count(MSG, { conversation: ids.chat, sender: 'ai' });
  const ask = async (body) => (await create(MSG, { organization: ids.orgA, conversation: ids.chat, channel: ids.channel, direction: 'inbound', type: 'text', body, sentAt: new Date() })).id;

  await ask('Hello, are you there?');
  const p = await run('A', 'connect.let_nexa_chat', { conversationId: ids.chat, goal: 'Find out what they need and book a call' });
  assert.equal(p.status, 'awaiting_confirmation', JSON.stringify(p));
  assert.equal(p.preview.verb, 'start');
  assert.ok(!(await auto()).ai?.takeover, 'nothing before the click');
  assert.equal((await press('A', 'approve', p.proposalId)).status, 200);
  assert.equal((await auto()).ai.goal, 'Find out what they need and book a call');
  await agent.idle();
  assert.ok(await aiSent() > 0, 'the waiting customer gets an answer right away');

  await agent.patchAutomation(ids.orgA, ids.chat, { handler: null, ai: null, aiTurns: 0 });
  const node = (id, type, typeId, config) => ({ id, type, typeId, label: id, position: { x: 0, y: 0 }, config });
  const graph = { nodes: [node('t', 'trigger', 'trigger_message_received', { keywords: ['price'] }), node('a', 'action', 'action_ai_chat', { goal: 'Answer the price question' })], edges: [{ id: 'e', sourceNodeId: 't', sourceHandle: 'output', targetNodeId: 'a', targetHandle: 'input' }] };
  const call = async (method, path_, body) => (await fetch(`${base}/api${path_}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ids.jwtA}`, 'X-Organization-Id': String(ids.orgA) }, body: JSON.stringify(body) })).json();
  const wf = (await call('POST', '/workflows', { name: 'Price questions', ...graph })).data;
  await call('POST', `/workflows/${wf.id}/activate`, {});
  const says = async (text) => {
    const id = await ask(text);
    await W.emitEvent(app, 'message.received', { orgId: ids.orgA, eventId: `message.received:${id}`, payload: { message: { id, conversationId: ids.chat, channel: 'webchat', text }, conversation: { id: ids.chat, channel: 'webchat' } } });
    await W.processDue(app);
    await agent.idle();
  };
  await says('Good morning');
  assert.ok(!(await auto()).ai?.takeover, 'no keyword, no take-over');
  await says('What is the price?');
  assert.equal((await auto()).ai?.goal, 'Answer the price question', JSON.stringify(await app.entityService.findMany('api::workflow.workflow-run', { limit: 5 })));
});

test('look-ups answer in every area', async () => {
  for (const [name, input] of [['org.find_teammates', {}], ['grow.find_contacts', { query: 'priya nair' }], ['grow.find_deals', { query: 'acme' }], ['grow.find_clients', {}], ['grow.meetings', { from: '2030-01-01', to: '2030-01-31' }], ['work.team_capacity', {}], ['work.timesheet_hours', { from: '2030-01-01', to: '2030-01-31' }], ['work.goals', {}], ['work.retainers', {}]]) {
    const out = await run('A', name, input);
    assert.ok(!out.error && !out.hidden, `${name}: ${JSON.stringify(out)}`);
    if (['org.find_teammates', 'grow.find_contacts', 'grow.find_deals', 'grow.meetings', 'work.team_capacity'].includes(name)) assert.ok(out.count > 0, `${name}: ${JSON.stringify(out)}`);
  }
});

test('a member cannot build automations, start projects, hand out work or edit someone else\'s lead', async () => {
  assert.ok((await run('M', 'grow.create_automation', { description: 'When a deal is won, create a task' })).hidden);
  assert.ok((await run('M', 'work.create_project', { name: 'X' })).hidden);
  const lead = await run('M', 'grow.update_lead', { leadId: ids.lead, city: 'Delhi' });
  assert.ok(lead.hidden || lead.status === 403, JSON.stringify(lead));
  const task = await run('M', 'work.create_tasks', { tasks: [{ name: 'X', assigneeUserId: ids.userA }] });
  assert.ok(task.hidden || task.status >= 403, JSON.stringify(task));
});
