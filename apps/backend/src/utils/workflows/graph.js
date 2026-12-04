'use strict';

/** Canvas graph helpers: { nodes: [{id,typeId,type,label,config}], edges: [{sourceNodeId,sourceHandle,targetNodeId}] }. */
const { TRIGGER_EVENT } = require('./events');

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

module.exports = { MAX_NODES, triggerOf, triggerEventOf, nextNodeIds, validateGraph };
