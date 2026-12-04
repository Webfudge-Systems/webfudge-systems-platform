'use strict';

/**
 * P6 workflow engine against a real Strapi on a throwaway SQLite database.  npm run test:workflows
 * Acceptance: deal.won → create project in Work → notify, end to end, visible in run history.
 * No real email / network: the mailer and fetch are replaced through engine.deps.
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-workflows-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', WORKFLOW_AUTODRAIN: 'false', AI_ENABLED: 'true', AI_PROVIDER: 'mock',
});
delete process.env.RESEND_API_KEY;
delete process.env.REDIS_URL;
delete process.env.ANTHROPIC_API_KEY;

let app; let base; let W;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};
const mails = [];
const fetches = [];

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
const create = (uid, data) => app.entityService.create(uid, { data });
const asA = (m, u, b) => api(m, u, { token: ids.jwtA, org: ids.orgA, body: b });
const asB = (m, u, b) => api(m, u, { token: ids.jwtB, org: ids.orgB, body: b });
const asMember = (m, u, b) => api(m, u, { token: ids.jwtM, org: ids.orgA, body: b });
const count = (uid, orgId) => app.db.query(uid).count({ where: { organization: orgId } });
const node = (id, typeId, type, config = {}, label) => ({ id, typeId, type, label: label || typeId, config, position: { x: 0, y: 0 } });
const edge = (a, b, h = 'output') => ({ id: `${a}-${b}`, sourceNodeId: a, sourceHandle: h, targetNodeId: b, targetHandle: 'input' });
const chain = (trigger, ...steps) => ({
  nodes: [node('t', trigger.typeId, 'trigger', trigger.config), ...steps.map((s, i) => node(`s${i}`, s.typeId, s.type || 'action', s.config))],
  edges: steps.map((_, i) => edge(i === 0 ? 't' : `s${i - 1}`, `s${i}`)),
});
async function makeWorkflow(token, org, name, graph, activate = true) {
  for (const w of await app.entityService.findMany('api::workflow.workflow', { filters: { organization: org, status: 'active' }, limit: 100 })) await app.entityService.update('api::workflow.workflow', w.id, { data: { status: 'paused' } }); // isolate tests
  const res = await api('POST', '/workflows', { token, org, body: { name, ...graph } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  if (activate) assert.equal((await api('POST', `/workflows/${res.body.data.id}/activate`, { token, org })).status, 200);
  return res.body.data.id;
}
const runsOf = (wfId) => app.entityService.findMany('api::workflow.workflow-run', { filters: { workflow: wfId }, sort: [{ id: 'asc' }], limit: 50 });
const stepsOf = (runId) => app.entityService.findMany('api::workflow.workflow-run-step', { filters: { run: runId }, sort: [{ id: 'asc' }], limit: 50 });
const deal = (orgId, userId, extra = {}) => create('api::deal.deal', { name: 'Acme redesign', stage: 'prospect', value: 250000, organization: orgId, assignedTo: userId, ...extra });
const settle = async (fn, ms = 3000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 25)); } };

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((resolve) => app.server.httpServer.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  W = require('../../src/utils/workflows');
  require('../../src/utils/ai').setProvider(require('@webfudge/ai').createMockProvider({ respond: require('../../src/utils/ai/mock-responder').mockRespond }));
  W.deps.sendMail = async (m) => { mails.push(m); return { sent: true }; };
  W.deps.fetch = async (url, init) => { fetches.push({ url, init }); return { status: fetches.fail ? 500 : 200 }; };
  W.deps.lookup = () => [{ address: '93.184.216.34' }];

  const { addMember } = require('../../src/utils/saas-org');
  const [crmApp] = await app.entityService.findMany('api::app.app', { filters: { slug: 'crm' }, limit: 1 });
  const user = async (name) => app.plugin('users-permissions').service('user').add({ username: `${name}${Date.now()}`, email: `${name.toLowerCase()}@wf.test`, firstName: name, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  const jwt = (id) => app.plugin('users-permissions').service('jwt').issue({ id });
  for (const [key, role] of [['A', 'Admin'], ['B', 'Admin'], ['M', 'Member']]) {
    if (key !== 'M') {
      const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `wf-${key.toLowerCase()}-${Date.now()}` });
      ids[`org${key}`] = org.id;
      await create('api::subscription.subscription', { organization: org.id, app: crmApp.id, status: 'active', planCode: 'standard', startDate: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 864e5), totalUsers: 5 });
    }
    const u = await user(`User${key}`);
    ids[`user${key}`] = u.id;
    await addMember(app, { orgId: key === 'M' ? ids.orgA : ids[`org${key}`], userId: u.id, role });
    ids[`jwt${key}`] = jwt(u.id);
  }
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('acceptance: deal.won → create project in Work → notify, shown in run history', async () => {
  const wfId = await makeWorkflow(ids.jwtA, ids.orgA, 'Won hand-off', chain({ typeId: 'trigger_deal_won' },
    { typeId: 'action_create_project', config: { name: 'Delivery: {{deal.name}}' } },
    { typeId: 'action_send_email', config: { to: 'owner', subject: 'Won: {{deal.name}}', body: 'Project created for {{deal.name}} ({{deal.value}})' } }));
  const d = await deal(ids.orgA, ids.userA);
  const res = await asA('PUT', `/deals/${d.id}`, { data: { stage: 'won' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  await settle(async () => (await runsOf(wfId)).length);
  assert.equal(await W.processDue(app), 1);

  const list = await asA('GET', `/workflows/runs?workflowId=${wfId}`);
  assert.equal(list.body.data.length, 1);
  assert.equal(list.body.data[0].status, 'succeeded');
  const detail = (await asA('GET', `/workflows/runs/${list.body.data[0].id}`)).body.data;
  assert.deepEqual(detail.steps.map((s) => s.status), ['succeeded', 'succeeded']);
  const [project] = await app.entityService.findMany('api::project.project', { filters: { organization: ids.orgA, sourceDeal: d.id }, limit: 1 });
  assert.equal(project.name, 'Delivery: Acme redesign');
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'usera@wf.test');
  assert.match(mails[0].subject, /Won: Acme redesign/);
  const audit = await app.entityService.findMany('api::crm-activity.crm-activity', { filters: { organization: ids.orgA, subjectType: 'workflow_run' }, limit: 10 });
  assert.ok(audit.length >= 2, 'actions are audited');
});

test('idempotency: the same event never runs a workflow twice', async () => {
  const wfId = await makeWorkflow(ids.jwtA, ids.orgA, 'Idem', chain({ typeId: 'trigger_lead_created' }, { typeId: 'action_add_note', config: { content: 'hi', recordType: 'lead' } }));
  const payload = { lead: { id: 1, source: 'website' } };
  await W.emitEvent(app, 'lead.created', { orgId: ids.orgA, eventId: 'lead.created:dup', payload });
  await W.emitEvent(app, 'lead.created', { orgId: ids.orgA, eventId: 'lead.created:dup', payload });
  assert.equal((await runsOf(wfId)).length, 1);
});

test('retry with exponential backoff, then give up; a failed run can be retried by hand', async () => {
  fetches.length = 0; fetches.fail = true;
  const wfId = await makeWorkflow(ids.jwtA, ids.orgA, 'Hook', chain({ typeId: 'trigger_lead_created' }, { typeId: 'utility_webhook', type: 'utility', config: { url: 'https://hooks.example.com/a', method: 'POST' } }));
  await W.emitEvent(app, 'lead.created', { orgId: ids.orgA, eventId: 'lead.created:hook', payload: { lead: { id: 2 } } });
  const t0 = new Date();
  await W.processDue(app, { now: t0 });
  let [run] = await runsOf(wfId);
  assert.equal(run.status, 'queued');
  assert.equal(run.attempt, 1);
  assert.ok(Math.abs(new Date(run.nextRunAt) - (t0.getTime() + 30000)) < 1500, 'first backoff 30s');
  assert.equal(await W.processDue(app, { now: new Date(t0.getTime() + 1000) }), 0, 'not due yet');
  await W.processDue(app, { now: new Date(t0.getTime() + 31000) });
  [run] = await runsOf(wfId);
  assert.equal(run.attempt, 2);
  assert.ok(Math.abs(new Date(run.nextRunAt) - (t0.getTime() + 31000 + 60000)) < 1500, 'second backoff 60s');
  await W.processDue(app, { now: new Date(t0.getTime() + 100000) });
  await W.processDue(app, { now: new Date(t0.getTime() + 500000) });
  [run] = await runsOf(wfId);
  assert.equal(run.status, 'failed');
  assert.equal(run.attempt, 4);
  assert.equal((await stepsOf(run.id)).filter((s) => s.status === 'failed').length, 4, 'every attempt is in the error log');
  assert.match(run.lastError, /500/);

  fetches.fail = false;
  const retry = await asA('POST', `/workflows/runs/${run.id}/retry`);
  assert.equal(retry.status, 202);
  await W.processDue(app);
  const rows = await runsOf(wfId);
  assert.equal(rows.at(-1).status, 'succeeded');
  assert.equal(rows.at(-1).retryOfRunId, run.id);
});

test('send WhatsApp fails visibly (no provider) and is not retried', async () => {
  const wfId = await makeWorkflow(ids.jwtA, ids.orgA, 'WA', chain({ typeId: 'trigger_lead_created' }, { typeId: 'action_send_whatsapp', config: { to: '+911234567890', body: 'Hello' } }));
  await W.emitEvent(app, 'lead.created', { orgId: ids.orgA, eventId: 'lead.created:wa', payload: { lead: { id: 3 } } });
  await W.processDue(app);
  const [run] = await runsOf(wfId);
  assert.equal(run.status, 'failed');
  assert.equal(run.attempt, 1);
  const [step] = await stepsOf(run.id);
  assert.equal(step.errorCode, 'CHANNEL_UNAVAILABLE');
  assert.match(step.error, /not available/i);
});

test('webhook to a private address is blocked', async () => {
  fetches.length = 0;
  const wfId = await makeWorkflow(ids.jwtA, ids.orgA, 'SSRF', chain({ typeId: 'trigger_lead_created' }, { typeId: 'utility_webhook', type: 'utility', config: { url: 'http://169.254.169.254/latest/meta-data' } }));
  await W.emitEvent(app, 'lead.created', { orgId: ids.orgA, eventId: 'lead.created:ssrf', payload: { lead: { id: 4 } } });
  await W.processDue(app);
  const [run] = await runsOf(wfId);
  assert.equal(run.status, 'failed');
  assert.equal((await stepsOf(run.id))[0].errorCode, 'URL_BLOCKED');
  assert.equal(fetches.length, 0, 'no request was made');
});

test('loop guard stops a workflow that triggers itself', async () => {
  const wfId = await makeWorkflow(ids.jwtA, ids.orgA, 'Loop', chain({ typeId: 'trigger_deal_stage_changed' }, { typeId: 'action_update_deal', config: { field: 'stage', value: 'proposal' } }));
  const d = await deal(ids.orgA, ids.userA, { stage: 'negotiation' });
  await W.emitEvent(app, 'deal.stage_changed', { orgId: ids.orgA, eventId: `loop:${d.id}`, payload: { deal: { id: d.id, stage: 'negotiation' }, previous: { stage: 'prospect' } } });
  await W.processDue(app);
  const runs = await runsOf(wfId);
  assert.deepEqual(runs.map((r) => r.status), ['succeeded', 'failed']);
  assert.match(runs[1].lastError, /Loop guard/);
  assert.equal((await app.entityService.findOne('api::deal.deal', d.id)).stage, 'proposal');
});

test('all remaining actions: update field, assign, create task, add note, delay, condition branches', async () => {
  const d = await deal(ids.orgA, ids.userA, { stage: 'proposal' });
  const graph = {
    nodes: [node('t', 'trigger_deal_updated', 'trigger', { field: 'any' }), node('c', 'condition_if_else', 'condition', { field: 'deal.value', operator: 'greater_than', value: '1000' }),
      node('a1', 'action_update_deal', 'action', { field: 'value', value: '999' }), node('a2', 'action_assign_user', 'action', { assignedTo: String(ids.userA), recordType: 'deal' }),
      node('a3', 'action_create_task', 'action', { title: 'Follow up {{deal.name}}', dueInDays: 2, priority: 'high' }), node('a4', 'action_add_note', 'action', { content: 'Auto note', recordType: 'deal' }),
      node('no', 'action_add_note', 'action', { content: 'SHOULD NOT RUN', recordType: 'deal' }), node('d', 'utility_delay', 'utility', { duration: 2, unit: 'hours' }), node('after', 'action_add_note', 'action', { content: 'after wait', recordType: 'deal' })],
    edges: [edge('t', 'c'), edge('c', 'a1', 'output-true'), edge('c', 'no', 'output-false'), edge('a1', 'a2'), edge('a2', 'a3'), edge('a3', 'a4'), edge('a4', 'd'), edge('d', 'after')],
  };
  const wfId = await makeWorkflow(ids.jwtA, ids.orgA, 'Everything', graph);
  await W.emitEvent(app, 'deal.updated', { orgId: ids.orgA, eventId: `all:${d.id}`, payload: { deal: { id: d.id, name: 'Acme redesign', stage: 'proposal', value: 5000 }, changed: ['value'] } });
  const t0 = new Date();
  await W.processDue(app, { now: t0 });
  let [run] = await runsOf(wfId);
  assert.equal(run.status, 'waiting', 'parked on the delay');
  const steps = await stepsOf(run.id);
  assert.ok(!steps.some((s) => s.nodeId === 'no'), 'false branch skipped');
  assert.equal((await app.entityService.findOne('api::deal.deal', d.id)).value, 999);
  const tasks = await app.entityService.findMany('api::task.task', { filters: { organization: ids.orgA, name: 'Follow up Acme redesign' }, limit: 5 });
  assert.equal(tasks.length, 1);
  await W.processDue(app, { now: new Date(t0.getTime() + 3 * 3600000) });
  [run] = await runsOf(wfId);
  assert.equal(run.status, 'succeeded');
  assert.deepEqual((await stepsOf(run.id)).map((s) => s.nodeId).slice(-2), ['d', 'after'].slice(0, 1).concat('after'));
});

test('cross-org isolation: API, events and action targets', async () => {
  const wfA = await makeWorkflow(ids.jwtA, ids.orgA, 'A only', chain({ typeId: 'trigger_deal_won' }, { typeId: 'action_add_note', config: { content: 'x', recordType: 'deal' } }));
  assert.equal((await asB('GET', `/workflows/${wfA}`)).status, 404);
  assert.equal((await asB('PUT', `/workflows/${wfA}`, { name: 'hijack' })).status, 404);
  assert.equal((await asB('POST', `/workflows/${wfA}/deactivate`)).status, 404);
  assert.ok(!(await asB('GET', '/workflows')).body.data.some((w) => w.id === wfA));
  const before = (await runsOf(wfA)).length;
  await W.emitEvent(app, 'deal.won', { orgId: ids.orgB, eventId: 'b:1', payload: { deal: { id: 1, stage: 'won' } } });
  assert.equal((await runsOf(wfA)).length, before, 'org B event does not trigger org A workflow');
  const [runA] = await app.entityService.findMany('api::workflow.workflow-run', { filters: { organization: ids.orgA }, limit: 1 });
  assert.equal((await asB('GET', `/workflows/runs/${runA.id}`)).status, 404);
  assert.equal((await asB('POST', `/workflows/runs/${runA.id}/retry`)).status, 404);
  // org B workflow pointing at org A's deal id must not touch it
  const dA = await deal(ids.orgA, ids.userA, { stage: 'proposal' });
  const wfB = await makeWorkflow(ids.jwtB, ids.orgB, 'B steals', chain({ typeId: 'trigger_deal_won' }, { typeId: 'action_update_deal', config: { field: 'stage', value: 'lost' } }));
  await W.emitEvent(app, 'deal.won', { orgId: ids.orgB, eventId: 'b:2', payload: { deal: { id: dA.id, stage: 'won' } } });
  await W.processDue(app, { orgId: ids.orgB });
  const [rb] = await runsOf(wfB);
  assert.equal(rb.status, 'failed');
  assert.equal((await app.entityService.findOne('api::deal.deal', dA.id)).stage, 'proposal');
});

test('dry run: conditions evaluated, actions described, no side effects', async () => {
  const graph = chain({ typeId: 'trigger_deal_won' }, { typeId: 'action_create_project', config: { name: 'P' } }, { typeId: 'action_send_email', config: { to: 'x@y.com', subject: 's', body: 'b' } },
    { typeId: 'action_send_whatsapp', config: { to: '+911', body: 'b' } });
  const counts = async () => [await count('api::project.project', ids.orgA), await count('api::workflow.workflow-run', ids.orgA), await count('api::workflow.workflow-run-step', ids.orgA), await count('api::task.task', ids.orgA)];
  const before = await counts();
  const mailsBefore = mails.length;
  const res = await asA('POST', '/workflows/test', { ...graph });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const steps = res.body.data.steps;
  assert.equal(steps[0].status, 'would_run');
  assert.equal(steps[1].output.wouldSend, true);
  assert.equal(steps[2].status, 'would_run');
  assert.equal(steps[2].output.available, false, 'WhatsApp reported as not available');
  assert.deepEqual(await counts(), before);
  assert.equal(mails.length, mailsBefore, 'no email sent');
});

test('RBAC: members read, admins and managers edit', async () => {
  const wf = await makeWorkflow(ids.jwtA, ids.orgA, 'RBAC', chain({ typeId: 'trigger_lead_created' }, { typeId: 'action_add_note', config: { content: 'x', recordType: 'lead' } }), false);
  assert.equal((await asMember('GET', '/workflows')).status, 200);
  assert.equal((await asMember('GET', `/workflows/${wf}`)).status, 200);
  assert.equal((await asMember('POST', '/workflows', { name: 'no' })).status, 403);
  assert.equal((await asMember('PUT', `/workflows/${wf}`, { name: 'no' })).status, 403);
  assert.equal((await asMember('POST', `/workflows/${wf}/activate`)).status, 403);
  assert.equal((await asMember('POST', '/workflows/test', {})).status, 403);
});

test('editing creates a new version; in-flight runs keep theirs; invalid graphs cannot be activated', async () => {
  const wf = await makeWorkflow(ids.jwtA, ids.orgA, 'Versions', chain({ typeId: 'trigger_lead_created' }, { typeId: 'action_add_note', config: { content: 'v1 note', recordType: 'lead' } }));
  await W.emitEvent(app, 'lead.created', { orgId: ids.orgA, eventId: 'lead.created:ver', payload: { lead: { id: 9 } } });
  const edited = await asA('PUT', `/workflows/${wf}`, { ...chain({ typeId: 'trigger_lead_created' }, { typeId: 'action_add_note', config: { content: 'v2 note', recordType: 'lead' } }) });
  assert.equal(edited.body.data.version, 2);
  const [run] = await runsOf(wf);
  assert.equal(run.workflowVersion, 1, 'queued run stays on v1');
  assert.equal((await asA('POST', `/workflows/${(await asA('POST', '/workflows', { name: 'empty' })).body.data.id}/activate`)).status, 400);
});

test('AI draft: plain text → canvas graph, not saved, not active', async () => {
  const before = await count('api::workflow.workflow', ids.orgA);
  const res = await asA('POST', '/workflows/generate', { prompt: 'When a deal is won create a project and email the owner' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.graph.nodes[0].typeId, 'trigger_deal_won');
  assert.ok(res.body.data.graph.nodes.length >= 3);
  assert.equal(await count('api::workflow.workflow', ids.orgA), before);
  assert.equal((await asMember('POST', '/workflows/generate', { prompt: 'x' })).status, 403);
});
