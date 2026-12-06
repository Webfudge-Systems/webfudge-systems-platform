// Node catalogue for the flow builder (C13). Mirrors apps/backend/src/utils/connect-flows/core.js.
export const NODE_META = {
  start: { label: 'Start', color: '#16a34a', hint: 'Trigger' },
  message: { label: 'Message', color: '#2563eb', hint: 'Send a text' },
  buttons: { label: 'Buttons / list', color: '#7c3aed', hint: 'Quick replies' },
  question: { label: 'Question', color: '#0891b2', hint: 'Ask and save the answer' },
  condition: { label: 'Condition', color: '#d97706', hint: 'Branch on answers or hours' },
  api_call: { label: 'API call', color: '#475569', hint: 'Call a web address' },
  assign: { label: 'Assign to agent', color: '#dc2626', hint: 'Hand over and end' },
  create_lead_deal: { label: 'Create lead / deal', color: '#ea580c', hint: 'Save to Grow' },
  delay: { label: 'Delay', color: '#64748b', hint: 'Wait, then continue' },
  end: { label: 'End', color: '#374151', hint: 'Finish the chat' },
}
export const ADDABLE = Object.keys(NODE_META).filter((t) => t !== 'start')
export const TRIGGERS = [
  { value: 'keyword', label: 'Keyword' },
  { value: 'first_message', label: 'First message' },
  { value: 'outside_hours', label: 'Outside business hours' },
  { value: 'ad_click', label: 'Click-to-WhatsApp ad', unavailable: true },
]
export const uid = (p) => `${p}_${Math.random().toString(36).slice(2, 7)}`

export function defaultConfig(type) {
  switch (type) {
    case 'message': return { text: '' }
    case 'buttons': return { text: '', variable: '', style: 'buttons', options: [{ id: uid('o'), title: 'Option 1' }] }
    case 'question': return { text: '', variable: '', validate: 'text' }
    case 'condition': return { branches: [{ id: uid('b'), label: 'Branch 1', match: 'all', rules: [{ kind: 'var', name: '', op: 'eq', value: '' }] }] }
    case 'api_call': return { method: 'GET', url: '', saveAs: '', responsePath: '' }
    case 'assign': return { message: '', userId: null }
    case 'create_lead_deal': return { createDeal: true, dealName: 'Chat enquiry' }
    case 'delay': return { duration: 5, unit: 'minutes' }
    case 'end': return { text: '' }
    default: return {}
  }
}

/** Output handles of a node: [{ id, label }]. Edges leave through these. */
export function handlesOf(node) {
  const c = node.config || {}
  switch (node.type) {
    case 'buttons': return (c.options || []).map((o) => ({ id: o.id, label: o.title || '…' }))
    case 'condition': return [...(c.branches || []).map((b) => ({ id: b.id, label: b.label || '…' })), { id: 'else', label: 'Otherwise' }]
    case 'api_call': return [{ id: 'out', label: 'OK' }, { id: 'error', label: 'Error' }]
    case 'assign':
    case 'end': return []
    default: return [{ id: 'out', label: '' }]
  }
}
