'use strict';

/** Canvas graph helpers: { nodes: [{id,typeId,type,label,config}], edges: [{sourceNodeId,sourceHandle,targetNodeId}] }. */
const { TRIGGER_EVENT } = require('./events');
const { rulesOf } = require('./conditions');

const MAX_NODES = 60;

function triggerOf(graph) {
  return (graph?.nodes || []).find((n) => n.type === 'trigger' && TRIGGER_EVENT[n.typeId]) || null;
}

function triggerEventOf(graph) {
  const t = triggerOf(graph);
  return t ? TRIGGER_EVENT[t.typeId] : null;
}

/** Ids of nodes reached from `nodeId` through `handle` ('output' | 'output-true' | 'output-false'). */
function nextNodeIds(graph, nodeId, handle) {
  return (graph.edges || [])
    .filter((e) => e.sourceNodeId === nodeId && (!handle || (e.sourceHandle || 'output') === handle || handle === '*'))
    .map((e) => e.targetNodeId);
}

/** What each step needs before the workflow can be switched on. */
const REQUIRED = {
  action_send_email: { subject: 'Add a subject.', body: 'Write the email.' },
  action_create_task: { title: 'Give the task a title.' },
  action_update_deal: { field: 'Choose what to change.', value: 'Choose the new value.' },
  action_update_lead: { field: 'Choose what to change.', value: 'Choose the new value.' },
  action_assign_user: { assignedTo: 'Choose who gets it.' },
  action_add_note: { content: 'Write the note.' },
  action_notify: { message: 'Write the notification.' },
  action_reply_chat: { body: 'Write the reply.' },
  action_enroll_cadence: { cadenceId: 'Choose a cadence.' },
  utility_webhook: { url: 'Add the web address to call.' },
  utility_delay: { duration: 'Set how long to wait.' },
};
const blank = (v) => v == null || !String(v).trim();

/** Unfinished steps: [{ nodeId, message }]. */
function stepProblems(graph) {
  const out = [];
  for (const n of graph?.nodes || []) {
    const c = n.config || {};
    const missing = Object.entries(REQUIRED[n.typeId] || {}).find(([key]) => blank(c[key]));
    if (missing) out.push({ nodeId: n.id, message: `${n.label || n.typeId}: ${missing[1]}` });
    else if (n.typeId === 'action_send_whatsapp' && blank(c.body) && blank(c.templateId)) out.push({ nodeId: n.id, message: `${n.label || n.typeId}: Write the message or choose a template.` });
    else if (n.type === 'condition' && rulesOf(c).some((r) => blank(r.field))) out.push({ nodeId: n.id, message: `${n.label || 'Condition'}: Choose what to check.` });
  }
  return out;
}

/** Problems that make a workflow unsafe to activate (empty list = ok). */
function validateGraph(graph, knownActions) {
  const errors = [];
  const nodes = graph?.nodes || [];
  if (!nodes.length) return ['The workflow is empty.'];
  if (nodes.length > MAX_NODES) errors.push(`A workflow can have at most ${MAX_NODES} steps.`);
  if (!triggerOf(graph)) errors.push('Pick a trigger to start the workflow.');
  const ids = new Set(nodes.map((n) => n.id));
  for (const e of graph.edges || []) if (!ids.has(e.sourceNodeId) || !ids.has(e.targetNodeId)) errors.push('A connection points at a missing step.');
  for (const n of nodes) {
    if ((n.type === 'action' || n.type === 'utility') && !knownActions[n.typeId]) errors.push(`Unknown action "${n.typeId}".`);
  }
  return errors;
}

module.exports = { MAX_NODES, triggerOf, triggerEventOf, nextNodeIds, validateGraph, stepProblems };
