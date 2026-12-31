'use strict';

/**
 * Workflow engine (P6). A run row is the queue job: queued → running → succeeded | failed, or waiting (delay).
 * Events create runs (idempotent per workflow + event id); processDue() executes them with retries
 * (exponential backoff, max attempts), pinned to an immutable version of the graph.
 */

const crypto = require('node:crypto');
const { isSaas } = require('../platform');
const { ACTIONS } = require('./actions');
const { evaluate, renderTemplate } = require('./conditions');
const { matchesTrigger } = require('./events');
const { triggerOf, triggerEventOf, nextNodeIds } = require('./graph');
const { resolveEffectivePermissions, canAccessPermissions } = require('../rbac');

const UID = {
  workflow: 'api::workflow.workflow',
  version: 'api::workflow.workflow-version',
  run: 'api::workflow.workflow-run',
  step: 'api::workflow.workflow-run-step',
  member: 'api::organization-user.organization-user',
  activity: 'api::crm-activity.crm-activity',
};
const MAX_ATTEMPTS = () => Number(process.env.WORKFLOW_MAX_ATTEMPTS) || 4;
const MAX_CHAIN = 5;
const ORG_PER_MIN = () => Number(process.env.WORKFLOW_ORG_RATE_PER_MIN) || 60;
const MAX_STEPS_PER_RUN = 100;

const deps = {
  sendMail: (m) => require('../mailer').sendMail(m),
  fetch: (...a) => globalThis.fetch(...a),
  lookup: undefined,
};

const idOf = (v) => {
  const n = parseInt(String(v?.id ?? v), 10);
  return Number.isNaN(n) ? null : n;
};

/** 30s, 60s, 120s ... capped at 1h. attempt is the one that just failed (1-based). */
function backoffMs(attempt) {
  return Math.min(3600000, 30000 * 2 ** Math.max(0, attempt - 1));
}

function delayMs(cfg) {
  const n = Math.max(0, Number(cfg.duration) || 0);
  const unit = { minutes: 60000, hours: 3600000, days: 86400000, weeks: 604800000 }[cfg.unit] || 86400000;
  return Math.min(n * unit, 90 * 86400000);
}

// ---- actor + permissions -----------------------------------------------------------------

/** The workflow's service actor: acts in the org with the permissions of the person who last edited it (must still be a member). */
async function loadActor(strapi, workflow) {
  const orgId = idOf(workflow.organization);
  const userId = idOf(workflow.editor) || idOf(workflow.author);
  const rows = userId
    ? await strapi.entityService.findMany(UID.member, { filters: { organization: orgId, user: userId, isActive: true }, populate: { role: true }, limit: 1 })
    : [];
  const m = rows[0];
  return { type: 'workflow', workflowId: workflow.id, orgId, userId, member: m || null, perms: m ? resolveEffectivePermissions(m) : null, role: m?.role || null };
}

function permit(actor, action) {
  if (!action.requires) return true;
  if (!actor.member) return false;
  const [app, mod, level] = action.requires;
  return canAccessPermissions(actor.perms, app, mod, level, actor.role);
}

function makeCtx(strapi, { workflow, run, payload, actor, chain }) {
  const root = { ...payload, event: run.event, workflow: { id: workflow.id, name: workflow.name } };
  return { strapi, orgId: idOf(workflow.organization), workflow, run, payload, actor, chain, deps, render: (t) => renderTemplate(t, root) };
}

/**
 * Fill in the people and records around an event so steps can use {{contact.firstName}}, {{lead.phone}}...
 * Chat events only carry ids. What the event itself said always wins over what the record says now.
 */
async function hydrate(strapi, orgId, payload = {}) {
  const p = { ...payload };
  const load = async (uid, id, populate) => {
    const row = idOf(id) ? await strapi.db.query(uid).findOne({ where: { id: idOf(id), organization: orgId }, populate }) : null;
    return row || null;
  };
  const owner = (row) => idOf(row.assignedTo);
  if (p.message?.conversationId && !p.conversation) p.conversation = { id: p.message.conversationId, channel: p.message.channel };
  const contactId = p.contact?.id ?? p.message?.contactId ?? p.conversation?.contactId;
  const c = await load('api::contact.contact', contactId, { leadCompany: true, assignedTo: true });
  if (c) p.contact = { id: c.id, name: [c.firstName, c.lastName].filter((x) => x && x !== '-').join(' '), firstName: c.firstName, lastName: c.lastName === '-' ? '' : c.lastName, email: c.email, phone: c.phone, companyName: c.companyName, assignedTo: owner(c), ...(p.contact || {}) };
  const l = await load('api::lead-company.lead-company', p.lead?.id ?? c?.leadCompany ?? p.deal?.leadCompany, { assignedTo: true });
  if (l) p.lead = { id: l.id, companyName: l.companyName, status: l.status, source: l.source, email: l.email, phone: l.phone, city: l.city, segment: l.segment, assignedTo: owner(l), ...Object.fromEntries(Object.entries(p.lead || {}).filter(([, v]) => v != null)) };
  return p;
}

// ---- events → runs -----------------------------------------------------------------------

async function audit(strapi, orgId, run, workflow, summary, action = 'create') {
  try {
    await strapi.entityService.create(UID.activity, { data: { organization: orgId, action, subjectType: 'workflow_run', subjectId: run.id, summary: String(summary).slice(0, 500), meta: { workflowId: workflow.id, runId: run.id, actor: 'workflow' } } });
  } catch (e) {
    strapi.log.warn(`[workflows] audit write failed: ${e?.message || e}`);
  }
}

async function createRun(strapi, { workflow, version, event, eventId, payload, chain = [], retryOfRunId = null, key = null, status = 'queued', lastError = null }) {
  const orgId = idOf(workflow.organization);
  const idempotencyKey = key || `${workflow.id}:${eventId}`;
  const dup = await strapi.entityService.findMany(UID.run, { filters: { organization: orgId, idempotencyKey }, fields: ['id'], limit: 1 });
  if (dup.length) return { run: dup[0], duplicate: true };
  const run = await strapi.entityService.create(UID.run, {
    data: {
      organization: orgId, workflow: workflow.id, version: version.id, workflowVersion: version.version, status, event, idempotencyKey,
      payload, chain, attempt: 0, maxAttempts: MAX_ATTEMPTS(), nextRunAt: new Date().toISOString(), state: null, retryOfRunId, lastError,
      ...(status === 'failed' ? { finishedAt: new Date().toISOString() } : {}),
    },
  });
  return { run, duplicate: false };
}

async function latestVersion(strapi, workflow) {
  const rows = await strapi.entityService.findMany(UID.version, { filters: { workflow: workflow.id, version: workflow.latestVersion }, limit: 1 });
  return rows[0] || null;
}

/** Fan an event out to the org's active workflows. Never throws. Returns the runs it created. */
async function emitEvent(strapi, event, { orgId, payload = {}, eventId, chain = [], actorId = null } = {}) {
  const created = [];
  try {
    if (!isSaas() || !orgId) return created;
    const workflows = await strapi.entityService.findMany(UID.workflow, {
      filters: { organization: orgId, status: 'active', archived: false, triggerEvent: event }, populate: ['organization', 'author', 'editor'], limit: 200,
    });
    for (const wf of workflows) {
      const version = await latestVersion(strapi, wf);
      if (!version) continue;
      const trig = triggerOf(version.graph);
      if (!trig || !matchesTrigger(event, trig.config, payload)) continue;
      const id = eventId || `${event}:${crypto.randomUUID()}`;
      const looped = chain.includes(wf.id) || chain.length >= MAX_CHAIN;
      const { run, duplicate } = await createRun(strapi, {
        workflow: wf, version, event, eventId: id, payload: { ...payload, actorId }, chain,
        status: looped ? 'failed' : 'queued',
        lastError: looped ? 'Loop guard: this workflow was triggered by its own actions, so it was stopped.' : null,
      });
      if (!duplicate) created.push(run);
    }
    if (created.some((r) => r.status === 'queued') && process.env.WORKFLOW_AUTODRAIN !== 'false') {
      setImmediate(() => processDue(strapi, { orgId }).catch((e) => strapi.log.warn(`[workflows] drain failed: ${e?.message || e}`)));
    }
  } catch (e) {
    strapi.log.warn(`[workflows] emit ${event} failed: ${e?.message || e}`);
  }
  return created;
}

// ---- execution ---------------------------------------------------------------------------

async function recordStep(strapi, run, orgId, node, data) {
  return strapi.entityService.create(UID.step, { data: { run: run.id, organization: orgId, nodeId: node.id, nodeType: node.typeId || node.type, label: node.label || node.typeId, ...data } });
}

/** Walks the graph from `state`. `exec(node, handler, ctx)` performs (or describes) an action. Shared by real and dry runs. */
async function walk({ graph, state, evalCtx, onStep }) {
  const byId = new Map((graph.nodes || []).map((n) => [n.id, n]));
  let guard = 0;
  while (state.queue.length) {
    if (++guard > MAX_STEPS_PER_RUN) return { stop: 'failed', error: 'Too many steps in one run.' };
    const id = state.queue.shift();
    const node = byId.get(id);
    if (!node || state.done.includes(id)) continue;
    if (node.type === 'condition') {
      const ok = evaluate(node.config || {}, evalCtx);
      state.done.push(id);
      await onStep(node, { status: 'succeeded', output: { result: ok, branch: ok ? 'true' : 'false' } });
      state.queue.push(...nextNodeIds(graph, id, ok ? 'output-true' : 'output-false'));
      continue;
    }
    const out = await onStep(node, null, state);
    if (out === 'waiting') continue;
    if (out === 'failed') return { stop: 'failed' };
    if (out === 'retry') { state.queue.unshift(id); return { stop: 'retry' }; }
    state.done.push(id);
    state.queue.push(...nextNodeIds(graph, id, 'output'));
  }
  return { stop: Object.keys(state.waiting).length ? 'waiting' : 'succeeded' };
}

function startState(graph) {
  const trig = triggerOf(graph);
  return { queue: trig ? nextNodeIds(graph, trig.id, '*') : [], done: trig ? [trig.id] : [], waiting: {} };
}

async function executeRun(strapi, runId, now = new Date()) {
  const claimed = await strapi.db.query(UID.run).updateMany({ where: { id: runId, status: { $in: ['queued', 'waiting'] } }, data: { status: 'running' } });
  if (!claimed?.count) return null;
  const run = await strapi.entityService.findOne(UID.run, runId, { populate: ['organization', 'workflow', 'version'] });
  const orgId = idOf(run.organization);
  const workflow = await strapi.entityService.findOne(UID.workflow, idOf(run.workflow), { populate: ['organization', 'author', 'editor'] });
  const graph = run.version?.graph || { nodes: [], edges: [] };
  const attempt = (run.attempt || 0) + 1;
  const state = run.state ? JSON.parse(JSON.stringify(run.state)) : startState(graph);
  state.waiting = state.waiting || {};
  // resume delays that are due
  for (const [nid, at] of Object.entries(state.waiting)) {
    if (new Date(at) <= now) { delete state.waiting[nid]; state.done.push(nid); state.queue.push(...nextNodeIds(graph, nid, 'output')); }
  }
  const actor = await loadActor(strapi, workflow);
  const chain = [...(run.chain || []), workflow.id];
  const payload = await hydrate(strapi, orgId, run.payload || {});
  const ctx = makeCtx(strapi, { workflow, run, payload, actor, chain });
  const evalCtx = { ...payload, event: run.event };
  let lastError = null;
  let retryable = false;

  const onStep = async (node, pre, st) => {
    if (pre) return recordStep(strapi, run, orgId, node, { ...pre, attempt, startedAt: new Date().toISOString(), durationMs: 0 });
    const action = ACTIONS[node.typeId];
    const started = Date.now();
    const base = { attempt, startedAt: new Date(started).toISOString() };
    try {
      if (!action) throw Object.assign(new Error(`Unknown action "${node.typeId}".`), { code: 'UNKNOWN_ACTION' });
      if (node.typeId === 'utility_delay') {
        const at = new Date(now.getTime() + delayMs(node.config || {})).toISOString();
        st.waiting[node.id] = at;
        await recordStep(strapi, run, orgId, node, { ...base, status: 'waiting', output: { resumeAt: at }, durationMs: 0 });
        return 'waiting';
      }
      if (!permit(actor, action)) throw Object.assign(new Error('The person who last edited this workflow no longer has permission to run this action.'), { code: 'PERMISSION_DENIED' });
      const output = await action.run(ctx, node.config || {});
      await recordStep(strapi, run, orgId, node, { ...base, status: 'succeeded', output: output || {}, durationMs: Date.now() - started });
      await audit(strapi, orgId, run, workflow, `Workflow "${workflow.name}" ran "${node.label || node.typeId}"`);
      return 'ok';
    } catch (e) {
      lastError = `${node.label || node.typeId}: ${e.message}`;
      retryable = e.retryable !== false && !['UNKNOWN_ACTION', 'PERMISSION_DENIED'].includes(e.code);
      await recordStep(strapi, run, orgId, node, { ...base, status: 'failed', error: String(e.message).slice(0, 1000), errorCode: e.code || 'ERROR', durationMs: Date.now() - started });
      return retryable && attempt < (run.maxAttempts || MAX_ATTEMPTS()) ? 'retry' : 'failed';
    }
  };

  const res = await walk({ graph, state, evalCtx, onStep });
  const patch = { attempt, state, startedAt: run.startedAt || now.toISOString(), lastError: null };
  if (res.stop === 'retry') {
    // the failed node stays at the head of the queue so completed steps are never repeated
    Object.assign(patch, { status: 'queued', lastError, nextRunAt: new Date(now.getTime() + backoffMs(attempt)).toISOString() });
  } else if (res.stop === 'failed') {
    Object.assign(patch, { status: 'failed', lastError: lastError || res.error, finishedAt: now.toISOString() });
  } else if (res.stop === 'waiting') {
    Object.assign(patch, { status: 'waiting', nextRunAt: Object.values(state.waiting).sort()[0] });
  } else {
    Object.assign(patch, { status: 'succeeded', finishedAt: now.toISOString() });
  }
  await strapi.entityService.update(UID.run, runId, { data: patch });
  if (['succeeded', 'failed'].includes(patch.status)) {
    await strapi.entityService.update(UID.workflow, workflow.id, { data: { runCount: (workflow.runCount || 0) + 1, lastRunAt: now.toISOString() } });
  }
  return { id: runId, status: patch.status };
}

/** Cron entry: run due jobs, at most `ORG_PER_MIN` starts per org per minute. Returns how many executed. */
async function processDue(strapi, { now = new Date(), orgId = null, limit = 200 } = {}) {
  const filters = { status: { $in: ['queued', 'waiting'] }, nextRunAt: { $lte: now.toISOString() }, ...(orgId ? { organization: orgId } : {}) };
  const due = await strapi.entityService.findMany(UID.run, { filters, populate: ['organization'], sort: [{ nextRunAt: 'asc' }], limit });
  const started = {};
  let n = 0;
  for (const row of due) {
    const org = idOf(row.organization);
    if (started[org] === undefined) {
      started[org] = await strapi.db.query(UID.run).count({ where: { organization: org, startedAt: { $gte: new Date(now.getTime() - 60000).toISOString() } } });
    }
    if (started[org] >= ORG_PER_MIN()) continue;
    try {
      if (await executeRun(strapi, row.id, now)) { n += 1; started[org] += 1; }
    } catch (e) {
      strapi.log.error(`[workflows] run ${row.id} crashed: ${e?.message || e}`);
      await strapi.entityService.update(UID.run, row.id, { data: { status: 'failed', lastError: `Engine error: ${e?.message || e}`, finishedAt: new Date().toISOString() } }).catch(() => {});
    }
  }
  return n;
}

/** Dry run: same traversal, no writes and no side effects. */
async function dryRun(strapi, { workflow, graph, payload: raw = {}, event = null }) {
  const payload = await hydrate(strapi, idOf(workflow.organization), raw);
  const trig = triggerOf(graph);
  const ev = event || triggerEventOf(graph);
  const steps = [];
  if (!trig) return { status: 'failed', matchedTrigger: false, steps, error: 'No trigger.' };
  const matched = matchesTrigger(ev, trig.config, payload);
  const actor = await loadActor(strapi, workflow);
  const ctx = makeCtx(strapi, { workflow, run: { id: 0, event: ev }, payload, actor, chain: [] });
  const state = startState(graph);
  let failed = false;
  const onStep = async (node, pre) => {
    const label = node.label || node.typeId;
    if (pre) { steps.push({ nodeId: node.id, label, status: 'would_run', output: pre.output }); return 'ok'; }
    const action = ACTIONS[node.typeId];
    try {
      if (!action) throw Object.assign(new Error(`Unknown action "${node.typeId}".`), { code: 'UNKNOWN_ACTION' });
      if (!permit(actor, action)) throw Object.assign(new Error('You do not have permission to run this action.'), { code: 'PERMISSION_DENIED' });
      steps.push({ nodeId: node.id, label, status: 'would_run', output: await action.describe(ctx, node.config || {}) });
      return 'ok';
    } catch (e) {
      failed = true;
      steps.push({ nodeId: node.id, label, status: 'would_fail', error: e.message, errorCode: e.code || 'ERROR' });
      return 'failed';
    }
  };
  await walk({ graph, state, evalCtx: { ...payload, event: ev }, onStep });
  return { status: failed ? 'failed' : 'succeeded', matchedTrigger: matched, dryRun: true, steps };
}

async function retryRun(strapi, runId, orgId) {
  const run = await strapi.entityService.findOne(UID.run, runId, { populate: ['organization', 'workflow', 'version'] });
  if (!run || idOf(run.organization) !== orgId) return { error: 'not_found' };
  if (run.status !== 'failed') return { error: 'not_failed' };
  const workflow = await strapi.entityService.findOne(UID.workflow, idOf(run.workflow), { populate: ['organization'] });
  const { run: copy } = await createRun(strapi, {
    workflow, version: run.version, event: run.event, eventId: null, payload: run.payload, chain: run.chain || [], retryOfRunId: run.id,
    key: `${run.idempotencyKey}:retry:${crypto.randomUUID()}`,
  });
  return { run: copy };
}

module.exports = { UID, deps, backoffMs, emitEvent, createRun, executeRun, processDue, dryRun, retryRun, loadActor, startState, latestVersion, hydrate };
