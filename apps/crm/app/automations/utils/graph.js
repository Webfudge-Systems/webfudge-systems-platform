import { FLOW_NODE_WIDTH, createGraphOps } from '@webfudge/ui';
import { canvasEdges, canvasNodes, makeNode, newId, stepOf, triggerIn } from './steps';

/** Changes to a saved graph { nodes, edges }. Every function returns a new graph. */

const line = (source, handle, target) => ({ id: newId('e'), sourceNodeId: source, sourceHandle: handle, targetNodeId: target, targetHandle: 'input' });
const ops = createGraphOps({
  keys: { source: 'sourceNodeId', handle: 'sourceHandle', target: 'targetNodeId' },
  first: 'output',
  outs: (n) => (!stepOf(n.typeId) ? [] : n.type === 'condition' ? ['output-true', 'output-false'] : ['output']),
  make: makeNode,
  line,
  draw: (g) => ({ nodes: canvasNodes(g.nodes, {}).filter((n) => !n.placeholder), edges: canvasEdges(g.edges) }),
  ends: (n) => n.type === 'trigger' || n.type === 'condition',
});
export const { tidy, remove: removeStep } = ops;

/** Adds a step where the canvas (or the palette) asked for it. Returns { graph, id }. */
export function addStep(g, typeId, at, point, selectedId) {
  const step = stepOf(typeId);
  if (!step) return { graph: g, id: null };
  if (step.type !== 'trigger') return ops.add(g, typeId, at, point, selectedId);
  const old = triggerIn(g.nodes);
  if (old) return { id: old.id, graph: { ...g, nodes: g.nodes.map((n) => (n.id === old.id ? { ...makeNode(typeId, n.position), id: n.id } : n)) } };
  const roots = g.nodes.filter((n) => !g.edges.some((e) => e.targetNodeId === n.id));
  const node = makeNode(typeId, { x: roots[0]?.position?.x || 0, y: roots[0] ? roots[0].position.y - 188 : 0 });
  return { id: node.id, graph: { nodes: [node, ...g.nodes], edges: roots[0] ? [...g.edges, line(node.id, 'output', roots[0].id)] : g.edges } };
}

export function duplicateStep(g, id) {
  const n = g.nodes.find((q) => q.id === id);
  const copy = { ...n, id: newId(), config: JSON.parse(JSON.stringify(n.config || {})), position: { x: n.position.x + FLOW_NODE_WIDTH + 40, y: n.position.y } };
  return { id: copy.id, graph: { ...g, nodes: [...g.nodes, copy] } };
}

export const connect = (g, source, handle, target) => (source === target || triggerIn(g.nodes)?.id === target ? g : ops.connect(g, source, handle, target));

/** Ready-made template → graph. */
export function fromTemplate(t) {
  let g = { nodes: [], edges: [] };
  let last = null;
  let check = null;
  const add = (typeId, config, on) => {
    const node = { ...makeNode(typeId, { x: 0, y: 0 }) };
    node.config = { ...node.config, ...config };
    const from = on ? check : last;
    g = { nodes: [...g.nodes, node], edges: from ? [...g.edges, line(from, on ? { yes: 'output-true', no: 'output-false' }[on] : 'output', node.id)] : g.edges };
    last = node.id;
    if (node.type === 'condition') check = node.id;
  };
  add(...t.trigger);
  t.steps.forEach((s) => add(...s));
  return tidy(g);
}

/** Saved or drafted graph, made safe to draw: every step has a place and every line an id. */
export function normalize(raw) {
  const nodes = (raw?.nodes || []).map((n) => ({ ...n, label: n.label || stepOf(n.typeId)?.title || '', config: n.config || {} }));
  const edges = (raw?.edges || []).map((e) => ({ ...e, id: e.id || newId('e'), sourceHandle: e.sourceHandle || 'output' }));
  const placed = nodes.every((n) => Number.isFinite(n.position?.x) && Number.isFinite(n.position?.y));
  return placed ? { nodes, edges } : tidy({ nodes, edges });
}
