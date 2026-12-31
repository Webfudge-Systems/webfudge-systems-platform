'use strict';

/**
 * P6 workflows (SaaS only; 404 on Internal). Everything is scoped to ctx.state.orgId.
 * Read: any member with CRM access. Create / edit / activate / test / retry: org Admin or Manager.
 * Edits never touch in-flight runs: each save writes a new immutable workflow-version.
 */

const { isSaas } = require('../../../utils/platform');
const { requireModuleAccess, isPmOrgAdminRole, isPmOrgManagerRole } = require('../../../utils/rbac');
const W = require('../../../utils/workflows');
const { validateGraph, stepProblems, triggerEventOf, MAX_NODES } = require('../../../utils/workflows/graph');
const { whatsappStatus } = require('../../../utils/workflows/channels');
const { samplePayload } = require('../../../utils/workflows/samples');

const UID = W.UID;
const body = (ctx) => (ctx.request?.body?.data && typeof ctx.request.body.data === 'object' ? ctx.request.body.data : ctx.request?.body || {});
const intId = (v) => { const n = parseInt(String(v), 10); return Number.isNaN(n) || n <= 0 ? null : n; };
const relId = (v) => intId(v?.id ?? v);

function guard(ctx, edit = false) {
  if (!isSaas()) { ctx.notFound(); return false; }
  if (!ctx.state.user) { ctx.unauthorized('Missing or invalid credentials'); return false; }
  if (!ctx.state.orgId) { ctx.forbidden('No active organization'); return false; }
  if (requireModuleAccess(ctx, 'crm', 'leads', 'read')) return false;
  if (edit && !(isPmOrgAdminRole(ctx) || isPmOrgManagerRole(ctx))) { ctx.forbidden('Only admins and managers can change workflows.'); return false; }
  return true;
}

/** Keep only canvas fields we execute or render; bounded size. */
function cleanGraph(raw) {
  const g = raw && typeof raw === 'object' ? raw : {};
  const nodes = (Array.isArray(g.nodes) ? g.nodes : []).slice(0, MAX_NODES + 1).map((n) => ({
    id: String(n.id).slice(0, 60), typeId: n.typeId || null, type: n.type, label: String(n.label || '').slice(0, 120), description: String(n.description || '').slice(0, 300),
    iconName: n.iconName, position: n.position, isStart: Boolean(n.isStart), config: n.config && typeof n.config === 'object' ? n.config : {},
  }));
  const edges = (Array.isArray(g.edges) ? g.edges : []).slice(0, 200).map((e) => ({ id: String(e.id || ''), sourceNodeId: e.sourceNodeId, sourceHandle: e.sourceHandle || 'output', targetNodeId: e.targetNodeId, targetHandle: e.targetHandle || 'input' }));
  return { nodes, edges };
}

function shape(wf, version) {
  const graph = version?.graph || { nodes: [], edges: [] };
  return {
    id: wf.id, name: wf.name, description: wf.description || '', status: wf.status, version: wf.latestVersion, triggerEvent: wf.triggerEvent || null,
    runCount: wf.runCount || 0, lastRunAt: wf.lastRunAt || null, createdAt: wf.createdAt, updatedAt: wf.updatedAt, nodes: graph.nodes, edges: graph.edges,
  };
}

async function load(ctx, id) {
  const wf = id ? await strapi.entityService.findOne(UID.workflow, id, { populate: ['organization'] }) : null;
  if (!wf || relId(wf.organization) !== ctx.state.orgId || wf.archived) { ctx.notFound('Workflow not found'); return null; }
  return wf;
}

async function saveVersion(wf, graph, userId) {
  const next = (wf.latestVersion || 0) + 1;
  await strapi.entityService.create(UID.version, { data: { workflow: wf.id, organization: relId(wf.organization), version: next, graph, triggerEvent: triggerEventOf(graph), author: userId } });
  return next;
}

const stepShape = (s) => ({ id: s.id, nodeId: s.nodeId, nodeType: s.nodeType, label: s.label, status: s.status, attempt: s.attempt, output: s.output, error: s.error, errorCode: s.errorCode, startedAt: s.startedAt, durationMs: s.durationMs });
const runShape = (r) => ({ id: r.id, workflowId: relId(r.workflow), status: r.status, event: r.event, attempt: r.attempt, maxAttempts: r.maxAttempts, version: r.workflowVersion, lastError: r.lastError, nextRunAt: r.nextRunAt, startedAt: r.startedAt, finishedAt: r.finishedAt, createdAt: r.createdAt, retryOfRunId: r.retryOfRunId });

module.exports = {
  async meta(ctx) {
    if (!guard(ctx)) return;
    const orgId = ctx.state.orgId;
    const [whatsapp, aiChat, templates] = await Promise.all([
      whatsappStatus(orgId),
      require('../../../utils/connect-ai/agent').readiness(orgId),
      require('../../../utils/connect-whatsapp/templates').list(orgId, { status: 'approved' }).catch(() => []),
    ]);
    ctx.body = {
      data: {
        events: W.EVENTS, canEdit: isPmOrgAdminRole(ctx) || isPmOrgManagerRole(ctx), aiEnabled: require('../../../utils/ai').aiEnabled(),
        channels: [{ key: 'whatsapp', label: 'WhatsApp', available: whatsapp.available, reason: whatsapp.reason }],
        aiChat: { available: aiChat.ok, reason: aiChat.message || null },
        whatsappTemplates: whatsapp.available ? templates.map((t) => ({ id: t.id, name: t.name, body: t.body })) : [],
        projectTemplates: require('../../../utils/project-templates').listTemplates().map((t) => ({ key: t.key, name: t.name })),
      },
    };
  },

  async list(ctx) {
    if (!guard(ctx)) return;
    const rows = await strapi.entityService.findMany(UID.workflow, { filters: { organization: ctx.state.orgId, archived: false }, sort: [{ updatedAt: 'desc' }], limit: 200 });
    // The step types of each latest version, so the list can show what an automation does.
    const versions = rows.length ? await strapi.db.query(UID.version).findMany({ where: { $or: rows.map((w) => ({ workflow: w.id, version: w.latestVersion })) }, populate: { workflow: { select: ['id'] } } }) : [];
    const stepsOf = Object.fromEntries(versions.map((v) => [relId(v.workflow), (v.graph?.nodes || []).filter((n) => n.typeId).sort((x, y) => (y.type === 'trigger') - (x.type === 'trigger') || (x.position?.y || 0) - (y.position?.y || 0)).map((n) => n.typeId)]));
    ctx.body = { data: rows.map((w) => ({ id: w.id, steps: stepsOf[w.id] || [], name: w.name, description: w.description || '', status: w.status, version: w.latestVersion, triggerEvent: w.triggerEvent, runCount: w.runCount || 0, lastRunAt: w.lastRunAt, createdAt: w.createdAt, updatedAt: w.updatedAt })) };
  },

  async findOne(ctx) {
    if (!guard(ctx)) return;
    const wf = await load(ctx, intId(ctx.params.id));
    if (!wf) return;
    ctx.body = { data: shape(wf, await W.latestVersion(strapi, wf)) };
  },

  async create(ctx) {
    if (!guard(ctx, true)) return;
    const b = body(ctx);
    const graph = cleanGraph(b);
    const name = String(b.name || '').trim().slice(0, 120) || 'Untitled workflow';
    const wf = await strapi.entityService.create(UID.workflow, { data: { name, description: String(b.description || '').slice(0, 1000), status: 'draft', triggerEvent: triggerEventOf(graph), latestVersion: 1, organization: ctx.state.orgId, author: ctx.state.user.id, editor: ctx.state.user.id } });
    await strapi.entityService.create(UID.version, { data: { workflow: wf.id, organization: ctx.state.orgId, version: 1, graph, triggerEvent: triggerEventOf(graph), author: ctx.state.user.id } });
    ctx.status = 201;
    ctx.body = { data: shape({ ...wf, organization: ctx.state.orgId }, { graph }) };
  },

  async update(ctx) {
    if (!guard(ctx, true)) return;
    const wf = await load(ctx, intId(ctx.params.id));
    if (!wf) return;
    const b = body(ctx);
    const data = { editor: ctx.state.user.id };
    if (b.name !== undefined) data.name = String(b.name).trim().slice(0, 120) || wf.name;
    if (b.description !== undefined) data.description = String(b.description).slice(0, 1000);
    let graph = null;
    if (b.nodes !== undefined || b.edges !== undefined) {
      graph = cleanGraph(b);
      data.latestVersion = await saveVersion(wf, graph, ctx.state.user.id);
      data.triggerEvent = triggerEventOf(graph);
      if (wf.status === 'active' && (validateGraph(graph, W.ACTIONS).length || stepProblems(graph).length)) data.status = 'paused'; // never leave an invalid graph live
    }
    const saved = await strapi.entityService.update(UID.workflow, wf.id, { data });
    ctx.body = { data: shape({ ...saved, organization: ctx.state.orgId }, graph ? { graph } : await W.latestVersion(strapi, saved)) };
  },

  async archive(ctx) {
    if (!guard(ctx, true)) return;
    const wf = await load(ctx, intId(ctx.params.id));
    if (!wf) return;
    await strapi.entityService.update(UID.workflow, wf.id, { data: { archived: true, status: 'paused', editor: ctx.state.user.id } });
    ctx.body = { data: { id: wf.id, archived: true } };
  },

  async activate(ctx) {
    if (!guard(ctx, true)) return;
    const wf = await load(ctx, intId(ctx.params.id));
    if (!wf) return;
    const version = await W.latestVersion(strapi, wf);
    const steps = stepProblems(version?.graph);
    const problems = [...validateGraph(version?.graph, W.ACTIONS), ...steps.map((p) => p.message)];
    if (problems.length) return ctx.badRequest(problems[0], { problems, steps });
    const saved = await strapi.entityService.update(UID.workflow, wf.id, { data: { status: 'active', triggerEvent: triggerEventOf(version.graph), editor: ctx.state.user.id } });
    ctx.body = { data: shape({ ...saved, organization: ctx.state.orgId }, version) };
  },

  async deactivate(ctx) {
    if (!guard(ctx, true)) return;
    const wf = await load(ctx, intId(ctx.params.id));
    if (!wf) return;
    const saved = await strapi.entityService.update(UID.workflow, wf.id, { data: { status: 'paused', editor: ctx.state.user.id } });
    ctx.body = { data: shape({ ...saved, organization: ctx.state.orgId }, await W.latestVersion(strapi, saved)) };
  },

  /** Dry run: conditions are evaluated for real, actions only report what they would do. Nothing is written. */
  async test(ctx) {
    if (!guard(ctx, true)) return;
    const b = body(ctx);
    let wf = { id: 0, name: 'Test run', organization: ctx.state.orgId, author: ctx.state.user.id, editor: ctx.state.user.id };
    let graph = b.nodes ? cleanGraph(b) : null;
    if (b.id) {
      const found = await load(ctx, intId(b.id));
      if (!found) return;
      wf = { ...found, editor: ctx.state.user.id };
      graph = graph || (await W.latestVersion(strapi, found))?.graph;
    }
    if (!graph) return ctx.badRequest('Nothing to test yet.');
    const own = b.payload && typeof b.payload === 'object';
    const sample = own ? { payload: b.payload, label: null, real: false } : await samplePayload(strapi, ctx.state.orgId, graph, ctx.state.user.id);
    ctx.body = { data: { ...(await W.dryRun(strapi, { workflow: wf, graph, payload: sample.payload })), samplePayload: sample.payload, sample: { label: sample.label, real: sample.real } } };
  },

  async generate(ctx) {
    if (!guard(ctx, true)) return;
    const ai = require('../../../utils/ai');
    if (!ai.requireAiEnabled(ctx)) return ctx.body;
    try {
      ctx.body = { data: await require('../../../utils/workflows/generator').generateDraft(strapi, ctx, body(ctx).prompt, body(ctx).nodes ? cleanGraph(body(ctx)) : null) };
    } catch (err) {
      return ai.sendAiError(ctx, err);
    }
  },

  async listRuns(ctx) {
    if (!guard(ctx)) return;
    const q = ctx.query || {};
    const filters = { organization: ctx.state.orgId };
    if (intId(q.workflowId)) filters.workflow = intId(q.workflowId);
    if (q.status) filters.status = String(q.status);
    const rows = await strapi.entityService.findMany(UID.run, { filters, populate: ['workflow'], sort: [{ id: 'desc' }], limit: Math.min(intId(q.limit) || 50, 200) });
    ctx.body = { data: rows.map((r) => ({ ...runShape(r), workflowName: r.workflow?.name })) };
  },

  async getRun(ctx) {
    if (!guard(ctx)) return;
    const run = await strapi.entityService.findOne(UID.run, intId(ctx.params.runId), { populate: ['organization', 'workflow'] });
    if (!run || relId(run.organization) !== ctx.state.orgId) return ctx.notFound('Run not found');
    const steps = await strapi.entityService.findMany(UID.step, { filters: { organization: ctx.state.orgId, run: run.id }, sort: [{ id: 'asc' }], limit: 500 });
    ctx.body = { data: { ...runShape(run), workflowName: run.workflow?.name, payload: run.payload, steps: steps.map(stepShape) } };
  },

  async retry(ctx) {
    if (!guard(ctx, true)) return;
    const out = await W.retryRun(strapi, intId(ctx.params.runId), ctx.state.orgId);
    if (out.error === 'not_found') return ctx.notFound('Run not found');
    if (out.error === 'not_failed') return ctx.badRequest('Only failed runs can be retried.');
    if (process.env.WORKFLOW_AUTODRAIN !== 'false') setImmediate(() => W.processDue(strapi, { orgId: ctx.state.orgId }).catch(() => {}));
    ctx.status = 202;
    ctx.body = { data: runShape(out.run) };
  },
};
