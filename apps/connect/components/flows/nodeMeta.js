import { Bot, Clock, Flag, GitBranch, Globe, UserRound, HelpCircle, ListChecks, MessageSquare, Play, UserPlus } from 'lucide-react'
import { createGraphOps } from '@webfudge/ui'

/**
 * Steps of the chatbot flow builder: how they look and read on the canvas.
 * Types and config keys mirror apps/backend/src/utils/connect-flows/core.js.
 */
const clip = (s, n = 90) => (String(s || '').length > n ? `${String(s).slice(0, n)}…` : String(s || ''))
const plain = (s) => clip(String(s || '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, p) => (p === 'contact.firstName' ? 'first name' : p.split('.').pop())))

export const NODE_META = {
  start: { label: 'Start', icon: Play, tint: 'accent', hint: 'What starts this flow' },
  message: { group: 'talk', label: 'Send a message', icon: MessageSquare, tint: 'sky', hint: 'Says something, then goes on', summary: (c) => plain(c.text) },
  question: { group: 'talk', label: 'Ask a question', icon: HelpCircle, tint: 'sky', hint: 'Waits and saves the answer', summary: (c) => plain(c.text) },
  buttons: { group: 'talk', label: 'Offer choices', icon: ListChecks, tint: 'sky', hint: 'Buttons or a list to pick from', summary: (c) => plain(c.text) },
  ai_agent: { group: 'hand', label: 'Nexa takes the chat', icon: Bot, tint: 'ink', hint: 'Replies like a teammate from here', summary: (c) => plain(c.goal) },
  assign: { group: 'hand', label: 'Hand to a person', icon: UserRound, tint: 'sage', hint: 'The chat goes to the inbox', summary: (c) => plain(c.message) },
  create_lead_deal: { group: 'hand', label: 'Save to Grow', icon: UserPlus, tint: 'sage', hint: 'Creates a lead, and a deal if you want', summary: (c) => (c.createDeal === false ? 'Creates a lead' : `Lead and deal “${plain(c.dealName)}”`) },
  condition: { group: 'logic', label: 'Check something', icon: GitBranch, tint: 'sand', hint: 'Splits the path by an answer or hours', summary: (c) => ((c.branches || []).length ? `${c.branches.length + 1} paths` : '') },
  delay: { group: 'logic', label: 'Wait', icon: Clock, tint: 'neutral', hint: 'Pauses before the next step', summary: (c) => (c.duration ? `${c.duration} ${Number(c.duration) === 1 ? String(c.unit || 'minutes').replace(/s$/, '') : c.unit || 'minutes'}` : '') },
  api_call: { group: 'logic', label: 'Call another app', icon: Globe, tint: 'neutral', hint: 'Gets or sends data on the web', summary: (c) => (c.url ? `${c.method || 'GET'} ${clip(c.url, 60)}` : '') },
  end: { group: 'logic', label: 'End the chat', icon: Flag, tint: 'neutral', hint: 'Says goodbye and stops', summary: (c) => plain(c.text) },
}

export const stepGroups = [['talk', 'Talk to the customer'], ['hand', 'Hand over'], ['logic', 'Logic and timing']].map(([id, label]) => ({
  id,
  label,
  items: Object.entries(NODE_META).filter(([, m]) => m.group === id).map(([type, m]) => ({ id: type, title: m.label, description: m.hint, icon: m.icon, tint: m.tint })),
}))

export const TRIGGERS = [
  { value: 'first_message', label: 'Someone writes for the first time' },
  { value: 'keyword', label: 'A message has a keyword' },
  { value: 'outside_hours', label: 'A message comes outside your hours' },
]
export function triggerText(type, cfg = {}) {
  if (type === 'keyword') return cfg.keywords?.length ? `${cfg.match === 'exact' ? 'Message is' : 'Message has'} ${clip(cfg.keywords.join(', '), 60)}` : 'Choose the keywords'
  if (type === 'outside_hours') return 'A message comes outside your hours'
  if (type === 'ad_click') return 'Someone clicks an ad'
  return 'Someone writes for the first time'
}

export const uid = (p) => `${p}_${Math.random().toString(36).slice(2, 7)}`

export function defaultConfig(type) {
  switch (type) {
    case 'message': return { text: '' }
    case 'buttons': return { text: '', variable: '', style: 'buttons', options: [{ id: uid('o'), title: 'Option 1' }, { id: uid('o'), title: 'Option 2' }] }
    case 'question': return { text: '', variable: '', validate: 'text' }
    case 'condition': return { branches: [{ id: uid('b'), label: 'Yes', match: 'all', rules: [{ kind: 'var', name: '', op: 'eq', value: '' }] }] }
    case 'api_call': return { method: 'GET', url: '', saveAs: '', responsePath: '' }
    case 'assign': return { message: '', userId: null }
    case 'ai_agent': return { message: '', goal: 'Answer their question. If they could become a customer, find out what they need and get their name and email or phone number.' }
    case 'create_lead_deal': return { createDeal: true, dealName: 'Chat enquiry' }
    case 'delay': return { duration: 5, unit: 'minutes' }
    case 'end': return { text: '' }
    default: return {}
  }
}

/** Lines that leave a step: [{ id, label }]. */
export function handlesOf(node) {
  const c = node.config || {}
  switch (node.type) {
    case 'buttons': return (c.options || []).map((o) => ({ id: o.id, label: o.title || '…' }))
    case 'condition': return [...(c.branches || []).map((b) => ({ id: b.id, label: b.label || '…', tone: 'yes' })), { id: 'else', label: 'Otherwise', tone: 'no' }]
    case 'api_call': return [{ id: 'out', label: 'Worked' }, { id: 'error', label: 'Failed', tone: 'no' }]
    case 'assign':
    case 'ai_agent':
    case 'end': return []
    default: return [{ id: 'out', label: '' }]
  }
}

/** Saved graph → what the shared canvas draws. */
export function canvasNodes(graph, { flow, problems = [] } = {}) {
  return graph.nodes.map((n) => {
    const m = NODE_META[n.type] || {}
    const start = n.type === 'start'
    return {
      id: n.id, x: n.position?.x || 0, y: n.position?.y || 0,
      kind: start ? 'start' : n.type === 'condition' ? 'condition' : 'step',
      icon: m.icon, tint: m.tint, eyebrow: start ? 'Starts when' : undefined,
      title: start ? triggerText(flow?.triggerType, flow?.triggerConfig) : m.label || 'Unknown step',
      body: start ? undefined : m.summary?.(n.config || {}) || m.hint,
      problem: problems.find((p) => p.nodeId === n.id)?.message,
      handles: handlesOf(n),
    }
  })
}
export const canvasEdges = (edges) => edges.map((e) => ({ id: e.id, source: e.source, handle: e.sourceHandle || 'out', target: e.target }))

export const ops = createGraphOps({
  keys: { source: 'source', handle: 'sourceHandle', target: 'target' },
  first: 'out',
  outs: (n) => handlesOf(n).map((h) => h.id),
  make: (type, position) => ({ id: uid(type.slice(0, 3)), type, position, config: defaultConfig(type) }),
  line: (source, sourceHandle, target) => ({ id: uid('e'), source, sourceHandle, target }),
  draw: (g) => ({ nodes: canvasNodes(g), edges: canvasEdges(g.edges) }),
  ends: (n) => handlesOf(n).length !== 1,
})

/** A saved graph made safe to draw: every line has an id, and cards that would overlap are laid out again. */
export function normalize(raw) {
  const g = { nodes: raw?.nodes || [], edges: (raw?.edges || []).map((e) => ({ ...e, id: e.id || uid('e') })) }
  return ops.crowded(g) ? ops.tidy(g) : g
}

/** Changes a step's settings and drops lines whose choice or branch is gone. */
export function setConfig(g, id, config) {
  const nodes = g.nodes.map((n) => (n.id === id ? { ...n, config } : n))
  const live = new Set(handlesOf(nodes.find((n) => n.id === id)).map((h) => h.id))
  return { nodes, edges: g.edges.filter((e) => e.source !== id || live.has(e.sourceHandle || 'out')) }
}

/** Answers saved earlier in the flow, plus the contact's own details, for texts and checks. */
export function variablesOf(graph) {
  const names = [...new Set(graph.nodes.flatMap((n) => [n.config?.variable, n.config?.saveAs]).filter(Boolean))]
  return [
    ...names.map((v) => ({ value: v, label: v, group: 'Answers' })),
    ...[['firstName', 'First name'], ['email', 'Email'], ['phone', 'Phone'], ['companyName', 'Company']].map(([k, label]) => ({ value: `contact.${k}`, label, group: 'Contact' })),
  ]
}
