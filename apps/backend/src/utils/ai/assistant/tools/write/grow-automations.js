'use strict';

/**
 * Grow automations from plain words. The steps are drafted once, while the card is prepared, and kept with the proposal:
 * what the user sees on the card is exactly what gets saved.
 */

const { AiError } = require('@webfudge/ai');
const { isPmOrgAdminRole, isPmOrgManagerRole } = require('../../../../rbac');
const { generateDraft } = require('../../../../workflows/generator');
const { EVENTS } = require('../../../../workflows/events');
const { triggerOf, triggerEventOf, stepProblems } = require('../../../../workflows/graph');
const { runController } = require('../../run-controller');
const { appIsFull, hasWrite, invalid } = require('./common');
const { assertUndoWindow, rows } = require('./edit-tool');

const WORKFLOW = 'api::workflow.workflow';
const url = (id) => `/automations/${id}`;
const canEdit = (strapi) => async (actor, _i, orgId) => (isPmOrgAdminRole(actor.ctx) || isPmOrgManagerRole(actor.ctx)) && hasWrite(actor, 'crm', 'leads') && (await appIsFull(strapi, orgId, 'crm'));
const call = (strapi, actor, action, id, body) => runController(strapi, WORKFLOW, action, { state: actor.ctx.state, params: { id }, body }).then((r) => r.data);

/** The automation as a short read: when it starts, then what happens, with yes / no after a check. */
function outline(graph) {
  const trig = triggerOf(graph);
  const branch = Object.fromEntries((graph.edges || []).map((e) => [e.targetNodeId, { 'output-true': 'If yes', 'output-false': 'If no' }[e.sourceHandle]]));
  const steps = graph.nodes.filter((n) => n.type !== 'trigger');
  return [
    { label: 'Starts when', value: EVENTS[triggerEventOf(graph)] || trig?.label || 'Not set' },
    ...steps.slice(0, 10).map((n, i) => ({ label: branch[n.id] || `Step ${i + 1}`, value: n.label })),
    ...(steps.length > 10 ? [{ label: 'And more', value: `${steps.length - 10} other steps` }] : []),
  ];
}
const gaps = (graph) => stepProblems(graph).map((p) => p.message);
const status = { type: 'string', enum: ['on', 'off'] };

const createAutomation = (strapi) => ({
  key: 'grow.create_automation', action: 'grow.automation.create', app: 'crm', label: 'create an automation', permission: { app: 'crm', module: 'leads', access: 'write' },
  description: 'Propose an automation in Grow from a plain description: what starts it and what should happen (create tasks, assign people, send WhatsApp or email, let the AI answer a chat, wait, check a condition). Pass on everything the user said. The card shows the steps; it is saved switched off unless status is "on".',
  schema: { properties: { description: { type: 'string', required: true, minLength: 8, maxLength: 2000 }, status: { ...status, default: 'off', description: '"on" only when the user asked for it to be live right away' } } },
  canWrite: canEdit(strapi),
  prepare: async (input, { actor }) => { const d = await generateDraft(strapi, { state: actor.ctx.state }, input.description); return { name: d.name, graph: d.graph }; },
  async preview(input, { draft }) {
    const open = gaps(draft.graph);
    return { title: 'New automation', summary: draft.name, fields: [...outline(draft.graph), { label: 'After saving', value: input.status === 'on' && !open.length ? 'On' : 'Off, for you to review' }], warnings: open.length ? [`To finish in the builder: ${open[0]}`] : [] };
  },
  async execute(input, { actor, record }) {
    const { name, graph } = record.aiMeta.draft;
    const wf = await call(strapi, actor, 'create', undefined, { name, description: input.description.slice(0, 1000), ...graph });
    if (input.status === 'on' && !gaps(graph).length) await call(strapi, actor, 'activate', wf.id);
    return { result: { id: wf.id, name: wf.name, app: 'crm', url: url(wf.id) }, undoData: { id: wf.id }, subject: { type: 'workflow', id: wf.id }, summary: `Created automation "${wf.name}"` };
  },
  async undo({ id }, { record, actor }) {
    assertUndoWindow(record);
    await call(strapi, actor, 'archive', id);
  },
});

const updateAutomation = (strapi) => {
  const load = async (actor, id) => call(strapi, actor, 'findOne', id);
  return {
    key: 'grow.update_automation', action: 'grow.automation.update', app: 'crm', label: 'update an automation', permission: { app: 'crm', module: 'leads', access: 'write' },
    description: 'Propose a change to an existing automation in plain words, or switch it on or off.',
    schema: { properties: { automationId: { type: 'integer', required: true, min: 1, description: 'Look it up first' }, change: { type: 'string', maxLength: 2000, description: 'What should be different' }, status } },
    canWrite: canEdit(strapi),
    async prepare(input, { actor }) {
      if (!input.change && !input.status) throw invalid('Say what should change.');
      const wf = await load(actor, input.automationId);
      if (!input.change) return { name: wf.name, graph: null, before: { status: wf.status } };
      const d = await generateDraft(strapi, { state: actor.ctx.state }, input.change, { nodes: wf.nodes, edges: wf.edges });
      return { name: wf.name, graph: d.graph, version: wf.version };
    },
    async preview(input, { draft, actor }) {
      const wf = await load(actor, input.automationId);
      const graph = draft.graph || { nodes: wf.nodes, edges: wf.edges };
      const open = gaps(graph);
      if (input.status === 'on' && open.length) throw invalid(`It cannot be switched on yet. ${open[0]}`);
      return { verb: 'update', title: 'Update automation', summary: wf.name, fields: [...(draft.graph ? outline(graph) : []), ...rows([['Status', input.status && `${wf.status === 'active' ? 'On' : 'Off'} → ${input.status === 'on' ? 'On' : 'Off'}`]])], warnings: open.length ? [`To finish in the builder: ${open[0]}`] : [] };
    },
    async execute(input, { actor, record }) {
      const { graph, version } = record.aiMeta.draft;
      const wf = await load(actor, input.automationId);
      if (graph && wf.version !== version) throw invalid('Someone changed this automation in the meantime. Ask again to get a fresh suggestion.');
      if (graph) await call(strapi, actor, 'update', wf.id, graph);
      if (input.status) await call(strapi, actor, input.status === 'on' ? 'activate' : 'deactivate', wf.id);
      const now = await load(actor, wf.id);
      return { result: { id: wf.id, name: wf.name, app: 'crm', url: url(wf.id) }, undoData: { id: wf.id, version: now.version, active: wf.status === 'active', ...(graph && { graph: { nodes: wf.nodes, edges: wf.edges } }) }, subject: { type: 'workflow', id: wf.id }, summary: `Updated automation "${wf.name}"` };
    },
    async undo({ id, version, active, graph }, { record, actor }) {
      assertUndoWindow(record);
      const wf = await load(actor, id);
      if (wf.version !== version) throw new AiError('This automation was edited again since, so it was left as it is.', { code: 'AI_UNDO_CHANGED', status: 409 });
      if (graph) await call(strapi, actor, 'update', id, graph);
      if ((wf.status === 'active') !== active) await call(strapi, actor, active ? 'activate' : 'deactivate', id);
    },
  };
};

module.exports = [createAutomation, updateAutomation];
