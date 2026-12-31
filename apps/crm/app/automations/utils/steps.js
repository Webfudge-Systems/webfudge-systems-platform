import {
  AlarmClock, BellRing, Building2, CalendarClock, ClipboardCheck, FolderPlus, Frown, GitBranch, Hand, CircleDollarSign, Link2, Mail, MessageCircle,
  MessageSquareReply, MessagesSquare, PencilLine, Repeat2, RefreshCw, Send, Sparkles, StickyNote, Trophy, UserCheck, Webhook,
} from 'lucide-react';

/**
 * Every step the automation builder knows: how it looks, what it asks for and how it reads on the canvas.
 * The ids and config keys are the ones the workflow engine runs (apps/backend/src/utils/workflows).
 */

export const STAGES = [
  { value: 'discovery', label: 'Discovery' }, { value: 'prospect', label: 'Prospect' }, { value: 'proposal', label: 'Proposal' },
  { value: 'negotiation', label: 'Negotiation' }, { value: 'won', label: 'Won' }, { value: 'lost', label: 'Lost' },
];
const PRIORITIES = [{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }];
const CHANNELS = [
  { value: 'whatsapp', label: 'WhatsApp' }, { value: 'webchat', label: 'Website chat' }, { value: 'instagram', label: 'Instagram' },
  { value: 'messenger', label: 'Messenger' }, { value: 'email', label: 'Email' }, { value: 'sms', label: 'SMS' },
];
const CHAT_STATUS = [{ value: 'open', label: 'Open' }, { value: 'pending', label: 'Pending' }, { value: 'resolved', label: 'Resolved' }];
const UNITS = [{ value: 'minutes', label: 'minutes' }, { value: 'hours', label: 'hours' }, { value: 'days', label: 'days' }, { value: 'weeks', label: 'weeks' }];

export const OPERATORS = [
  { value: 'equals', label: 'is' }, { value: 'not_equals', label: 'is not' }, { value: 'contains', label: 'contains' },
  { value: 'contains_any', label: 'contains any of' }, { value: 'not_contains', label: 'does not contain' }, { value: 'greater_than', label: 'is more than' },
  { value: 'less_than', label: 'is less than' }, { value: 'is_not_empty', label: 'is filled in' }, { value: 'is_empty', label: 'is empty' },
];
export const NO_VALUE = ['is_empty', 'is_not_empty'];

const GROUPS = [
  { id: 'trigger', label: 'Starts when', startOnly: true },
  { id: 'chat', label: 'Talk to the customer' },
  { id: 'team', label: 'Work for your team' },
  { id: 'record', label: 'Update records' },
  { id: 'flow', label: 'Logic and timing' },
];

const blank = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);
const clip = (s, n = 90) => (String(s || '').length > n ? `${String(s).slice(0, n)}…` : String(s || ''));
/** "{{lead.companyName}}" reads as "Company name" on a card. */
export const plain = (s) => String(s || '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, p) => ALL_FIELDS.find((f) => f.value === p)?.label?.toLowerCase() || p.split('.').pop());
const nameIn = (options, value) => (options || []).find((o) => String(o.value) === String(value))?.label || value;

// Fields a text or a condition can use, by the record they come from.
const F = (group, key, rows) => rows.map(([k, label, options]) => ({ value: `${key}.${k}`, label, group, options }));
const LEAD = F('Lead', 'lead', [['companyName', 'Company name'], ['email', 'Lead email'], ['phone', 'Lead phone'], ['status', 'Lead status', 'statuses'], ['source', 'Lead source', 'sources'], ['segment', 'Segment'], ['city', 'City']]);
const CONTACT = F('Contact', 'contact', [['firstName', 'First name'], ['name', 'Full name'], ['email', 'Email'], ['phone', 'Phone'], ['companyName', 'Contact company']]);
const DEAL = F('Deal', 'deal', [['name', 'Deal name'], ['value', 'Deal value'], ['stage', 'Deal stage', STAGES], ['priority', 'Deal priority', PRIORITIES]]);
const TASK = F('Task', 'task', [['name', 'Task name'], ['priority', 'Task priority', PRIORITIES], ['status', 'Task status']]);
const CHAT = F('Chat', 'conversation', [['channel', 'Channel', CHANNELS], ['status', 'Chat status', CHAT_STATUS]]);
const MESSAGE = F('Message', 'message', [['text', 'Message text']]);
const ALL_FIELDS = [...LEAD, ...CONTACT, ...DEAL, ...TASK, ...CHAT, ...MESSAGE];
const FOR_CHAT = [...CONTACT, ...LEAD, ...CHAT];

const anyOf = (options, placeholder) => ({ kind: 'select', options, placeholder });
const channel = { key: 'channel', label: 'On', ...anyOf(CHANNELS, 'Any channel') };
const fromTo = [{ key: 'fromStage', label: 'From stage', ...anyOf(STAGES, 'Any stage') }, { key: 'toStage', label: 'To stage', ...anyOf(STAGES, 'Any stage') }];
const moved = (c) => (blank(c.fromStage) && blank(c.toStage) ? '' : `${blank(c.fromStage) ? 'Any stage' : nameIn(STAGES, c.fromStage)} to ${blank(c.toStage) ? 'any stage' : nameIn(STAGES, c.toStage)}`);
const onChannel = (c) => (blank(c.channel) || c.channel === 'any' ? 'Any channel' : nameIn(CHANNELS, c.channel));

const T = (id, title, description, icon, provides, fields = [], summary = () => '') => ({ id, type: 'trigger', group: 'trigger', tint: 'accent', title, description, icon, provides, fields, summary });
const S = (id, group, title, description, icon, tint, fields, summary, extra = {}) => ({ id, type: 'action', group, title, description, icon, tint, fields, summary, ...extra });

export const STEPS = [
  T('trigger_lead_created', 'New lead', 'A lead is added to Grow', Building2, [...LEAD], [
    { key: 'source', label: 'From source', kind: 'select', options: 'sources', placeholder: 'Any source' },
    { key: 'segment', label: 'Segment contains', kind: 'text', placeholder: 'Any segment' },
  ], (c, look) => [blank(c.source) || c.source === 'any' ? '' : `From ${nameIn(look.sources, c.source)}`, c.segment ? `segment ${c.segment}` : ''].filter(Boolean).join(', ') || 'From any source'),
  T('trigger_message_received', 'Message received', 'A customer writes to you', MessageCircle, [...MESSAGE, ...FOR_CHAT], [channel, {
    key: 'keywords', label: 'Only when it mentions', kind: 'text', placeholder: 'price, quote, demo', help: 'Separate words with commas. Leave empty for every message.',
  }], (c) => `${onChannel(c)}${blank(c.keywords) ? '' : `, mentions ${c.keywords}`}`),
  T('trigger_conversation_created', 'New chat', 'A new conversation starts', MessagesSquare, FOR_CHAT, [channel], onChannel),
  T('trigger_conversation_status_changed', 'Chat status changes', 'A chat is closed or reopened', RefreshCw, FOR_CHAT, [{ key: 'status', label: 'Changes to', ...anyOf(CHAT_STATUS, 'Any status') }], (c) => (blank(c.status) ? 'Any status' : `To ${nameIn(CHAT_STATUS, c.status).toLowerCase()}`)),
  T('trigger_sentiment_alert', 'Unhappy customer', 'A chat sounds upset or urgent', Frown, FOR_CHAT),
  T('trigger_lead_linked', 'Chat becomes a lead', 'A chat is linked to a lead', Link2, FOR_CHAT),
  T('trigger_deal_stage_changed', 'Deal changes stage', 'A deal moves in the pipeline', CircleDollarSign, [...DEAL, ...LEAD], fromTo, (c) => moved(c) || 'Any stage'),
  T('trigger_deal_won', 'Deal won', 'A deal is marked as won', Trophy, [...DEAL, ...LEAD]),
  T('trigger_deal_updated', 'Deal edited', 'Something on a deal changes', PencilLine, [...DEAL, ...LEAD], [
    { key: 'field', label: 'What changed', ...anyOf([{ value: 'stage', label: 'Stage' }, { value: 'value', label: 'Value' }, { value: 'priority', label: 'Priority' }], 'Anything') }, ...fromTo.map((f) => ({ ...f, showIf: (c) => c.field === 'stage' })),
  ], (c) => (blank(c.field) || c.field === 'any' ? 'Any change' : moved(c) || `The ${c.field} changes`)),
  T('trigger_task_overdue', 'Task overdue', 'A task passes its due date', AlarmClock, TASK, [{ key: 'priority', label: 'With priority', ...anyOf(PRIORITIES, 'Any priority') }], (c) => (blank(c.priority) ? 'Any task' : `${nameIn(PRIORITIES, c.priority)} priority`)),

  S('action_ai_chat', 'chat', 'Nexa takes the chat', 'Replies like a teammate until it is done', Sparkles, 'ink', [
    { key: 'goal', label: 'What should Nexa get done?', kind: 'textarea', rows: 5, vars: true, placeholder: 'Answer their question, find out the budget and offer to book a call.', help: 'Nexa answers from your Connect knowledge base and brings in a teammate when it is not sure.' },
  ], (c) => clip(plain(c.goal)) || 'Answers and hands over when unsure', { needs: 'chat', channel: 'aiChat' }),
  S('action_reply_chat', 'chat', 'Reply in the chat', 'Sends a set message', MessageSquareReply, 'sky', [{ key: 'body', label: 'Message', kind: 'textarea', vars: true, required: 'Write the reply.' }], (c) => clip(plain(c.body)), { needs: 'chat' }),
  S('action_send_whatsapp', 'chat', 'Send WhatsApp', 'Messages the customer', Send, 'sky', [
    { key: 'to', label: 'To', kind: 'text', vars: true, placeholder: 'The customer', help: 'Leave empty to use the number on the record.' },
    { key: 'templateId', label: 'Template', kind: 'select', options: 'whatsappTemplates', placeholder: 'No template', help: 'WhatsApp only allows an approved template when the customer has not written in the last 24 hours.' },
    { key: 'body', label: 'Message', kind: 'textarea', vars: true },
  ], (c, look) => clip(plain(c.body)) || (blank(c.templateId) ? '' : `Template: ${nameIn(look.whatsappTemplates, c.templateId)}`), { channel: 'whatsapp', check: (c) => (blank(c.body) && blank(c.templateId) ? 'Write the message or choose a template.' : null) }),
  S('action_send_email', 'chat', 'Send email', 'To the customer or your team', Mail, 'sky', [
    { key: 'to', label: 'To', kind: 'recipient' },
    { key: 'subject', label: 'Subject', kind: 'text', vars: true, required: 'Add a subject.' },
    { key: 'body', label: 'Message', kind: 'textarea', rows: 7, vars: true, required: 'Write the email.' },
  ], (c) => (blank(c.subject) ? '' : `${{ customer: 'To the customer', owner: 'To the owner' }[c.to || 'owner'] || `To ${c.to}`}: ${clip(plain(c.subject), 60)}`), { defaults: { to: 'owner' } }),
  S('action_enroll_cadence', 'chat', 'Start a cadence', 'Adds the lead to a follow-up plan', Repeat2, 'sky', [{ key: 'cadenceId', label: 'Cadence', kind: 'select', options: 'cadences', placeholder: 'Choose a cadence', required: 'Choose a cadence.', empty: 'There are no cadences yet. Create one under Sales, Cadences.' }], (c, look) => (blank(c.cadenceId) ? '' : String(nameIn(look.cadences, c.cadenceId)))),

  S('action_create_task', 'team', 'Create a task', 'With an owner and a due date', ClipboardCheck, 'sage', [
    { key: 'title', label: 'Task', kind: 'text', vars: true, required: 'Give the task a title.', placeholder: 'Call the customer' },
    { key: 'description', label: 'Details', kind: 'textarea', rows: 3, vars: true },
    { key: 'assignedTo', label: 'Assign to', kind: 'select', options: 'people', placeholder: 'The record’s owner' },
    { key: 'dueInDays', label: 'Due in (days)', kind: 'number', min: 0 },
    { key: 'priority', label: 'Priority', kind: 'choice', options: PRIORITIES },
  ], (c, look) => (blank(c.title) ? '' : `${clip(plain(c.title), 60)}, ${Number(c.dueInDays) ? `due in ${c.dueInDays} ${Number(c.dueInDays) === 1 ? 'day' : 'days'}` : 'due today'}${blank(c.assignedTo) ? '' : ` for ${nameIn(look.people, c.assignedTo)}`}`), { defaults: { dueInDays: 1, priority: 'medium' } }),
  S('action_notify', 'team', 'Notify a teammate', 'Shows up under their bell', BellRing, 'sage', [
    { key: 'assignedTo', label: 'Who', kind: 'select', options: 'people', placeholder: 'The record’s owner' },
    { key: 'message', label: 'Message', kind: 'textarea', rows: 3, vars: true, required: 'Write the notification.' },
  ], (c, look) => (blank(c.message) ? '' : `${blank(c.assignedTo) ? 'Owner' : nameIn(look.people, c.assignedTo)}: ${clip(plain(c.message), 70)}`)),
  S('action_assign_user', 'team', 'Assign an owner', 'Gives the record to someone', UserCheck, 'sage', [{ key: 'assignedTo', label: 'Assign to', kind: 'select', options: 'assignees', placeholder: 'Choose who gets it', required: 'Choose who gets it.' }], (c, look) => (blank(c.assignedTo) ? '' : String(nameIn(look.assignees, c.assignedTo)))),
  S('action_create_project', 'team', 'Create a project', 'Hands a deal over to Work', FolderPlus, 'sage', [
    { key: 'name', label: 'Project name', kind: 'text', vars: true, placeholder: 'Same as the deal' },
    { key: 'templateKey', label: 'Start from', kind: 'select', options: 'projectTemplates', placeholder: 'An empty project' },
  ], (c, look) => [plain(c.name) || 'Named after the deal', blank(c.templateKey) ? '' : nameIn(look.projectTemplates, c.templateKey)].filter(Boolean).join(', ')),

  S('action_update_lead', 'record', 'Update the lead', 'Status, source, city and more', Building2, 'rose', [
    { key: 'field', label: 'Change', kind: 'select', required: 'Choose what to change.', placeholder: 'Choose a field', options: [{ value: 'status', label: 'Status' }, { value: 'source', label: 'Source' }, { value: 'segment', label: 'Segment' }, { value: 'city', label: 'City' }, { value: 'nextConnectDate', label: 'Next connect date' }], clears: 'value' },
    { key: 'value', label: 'To', kind: 'valueOf', by: { status: 'statuses', source: 'sources', nextConnectDate: 'days' }, required: 'Choose the new value.' },
  ], (c, look) => changed({ status: 'Status', source: 'Source', segment: 'Segment', city: 'City', nextConnectDate: 'Next connect' }, c, { status: look.statuses, source: look.sources })),
  S('action_update_deal', 'record', 'Update the deal', 'Stage, value or priority', CircleDollarSign, 'rose', [
    { key: 'field', label: 'Change', kind: 'select', required: 'Choose what to change.', placeholder: 'Choose a field', options: [{ value: 'stage', label: 'Stage' }, { value: 'value', label: 'Value' }, { value: 'priority', label: 'Priority' }], clears: 'value' },
    { key: 'value', label: 'To', kind: 'valueOf', by: { stage: STAGES, priority: PRIORITIES, value: 'number' }, required: 'Choose the new value.' },
  ], (c) => changed({ stage: 'Stage', value: 'Value', priority: 'Priority' }, c, { stage: STAGES, priority: PRIORITIES })),
  S('action_add_note', 'record', 'Add a note', 'Written on the record’s activity', StickyNote, 'rose', [{ key: 'content', label: 'Note', kind: 'textarea', vars: true, required: 'Write the note.' }], (c) => clip(plain(c.content))),

  S('condition_if_else', 'flow', 'Yes or no', 'Splits the path by a check', GitBranch, 'sand', [{ key: 'rules', label: 'Check that', kind: 'rules' }], (c) => rulesOf(c).filter((r) => r.field).map(ruleText).join(c.match === 'any' ? ' or ' : ' and '), {
    type: 'condition', defaults: { match: 'all', rules: [{ field: '', operator: 'equals', value: '' }] }, check: (c) => (rulesOf(c).some((r) => blank(r.field)) ? 'Choose what to check.' : null),
  }),
  S('utility_delay', 'flow', 'Wait', 'Pauses before the next step', CalendarClock, 'neutral', [{ key: 'duration', label: 'Wait for', kind: 'duration', units: UNITS, required: 'Set how long to wait.' }], (c) => (blank(c.duration) ? '' : `${c.duration} ${Number(c.duration) === 1 ? String(c.unit || 'days').replace(/s$/, '') : c.unit || 'days'}`), { type: 'utility', defaults: { duration: 1, unit: 'days' } }),
  S('utility_webhook', 'flow', 'Call another app', 'Sends the details to a web address', Webhook, 'neutral', [
    { key: 'url', label: 'Web address', kind: 'text', vars: true, required: 'Add the web address to call.', placeholder: 'https://' },
    { key: 'method', label: 'Method', kind: 'select', options: ['POST', 'GET', 'PUT', 'PATCH'].map((m) => ({ value: m, label: m })) },
    { key: 'headers', label: 'Headers', kind: 'textarea', rows: 2, placeholder: '{ "X-Key": "…" }', help: 'Optional, as JSON.' },
    { key: 'body', label: 'Body', kind: 'textarea', rows: 4, vars: true, showIf: (c) => c.method !== 'GET', help: 'Leave empty to send the whole event.' },
  ], (c) => (blank(c.url) ? '' : `${c.method || 'POST'} ${clip(c.url, 60)}`), { type: 'utility', defaults: { method: 'POST' } }),
];

function changed(labels, c, options) {
  if (blank(c.field) || blank(c.value)) return '';
  if (c.field === 'nextConnectDate') return `Next connect in ${c.value} days`;
  return `${labels[c.field] || c.field} to ${nameIn(options[c.field], plain(c.value))}`;
}
export const rulesOf = (c) => (Array.isArray(c?.rules) && c.rules.length ? c.rules : [{ field: c?.field || '', operator: c?.operator || 'equals', value: c?.value ?? '' }]);
function ruleText(r) {
  const field = ALL_FIELDS.find((f) => f.value === r.field);
  const op = OPERATORS.find((o) => o.value === r.operator)?.label || 'is';
  const value = Array.isArray(field?.options) ? nameIn(field.options, r.value) : r.value !== '' && !Number.isNaN(Number(r.value)) ? Number(r.value).toLocaleString('en-IN') : r.value;
  return `${field?.label || r.field} ${op}${NO_VALUE.includes(r.operator) ? '' : ` ${value ?? ''}`}`;
}

const BY_ID = Object.fromEntries(STEPS.map((s) => [s.id, s]));
export const stepOf = (typeId) => BY_ID[typeId] || null;
export const triggerIn = (nodes) => nodes.find((n) => n.type === 'trigger') || null;
/** Details the chosen start gives to the steps after it. */
export const fieldsFor = (nodes) => stepOf(triggerIn(nodes)?.typeId)?.provides || [];
const isChat = (nodes) => fieldsFor(nodes).some((f) => f.group === 'Chat');

/** Palette groups; a step that cannot work here says why instead of failing later. */
export function stepGroups(nodes, meta) {
  const chat = !triggerIn(nodes) || isChat(nodes);
  return GROUPS.map((g) => ({
    ...g,
    folded: Boolean(g.startOnly && triggerIn(nodes)), // the start is chosen: make room for the steps
    items: STEPS.filter((s) => s.group === g.id).map((s) => ({
      ...s,
      note: s.needs === 'chat' && !chat ? 'Needs a start from the chat list' : unavailable(s, meta) ? 'Not connected yet' : undefined,
      disabled: s.needs === 'chat' && !chat,
    })),
  }));
}
/** Why this step cannot run in this organization yet, in words people can act on. */
export const unavailable = (step, meta) => {
  if (!meta || !step?.channel) return null;
  const state = step.channel === 'aiChat' ? meta.aiChat : (meta.channels || []).find((c) => c.key === step.channel);
  return state && state.available === false ? state.reason || 'This is not connected yet.' : null;
};

/** What is still missing on a step (null when it is ready). Mirrors stepProblems() on the server. */
export function problemOf(node, nodes) {
  const step = stepOf(node.typeId);
  if (!step) return 'This step is no longer available. Delete it or pick another.';
  const c = node.config || {};
  if (step.needs === 'chat' && triggerIn(nodes) && !isChat(nodes)) return 'Only works when a chat starts the automation.';
  return step.check?.(c) || step.fields.find((f) => f.required && blank(c[f.key]))?.required || null;
}

let seq = 0;
export const newId = (p = 'n') => `${p}${Date.now().toString(36)}${(seq += 1).toString(36)}`;
export function makeNode(typeId, position) {
  const s = stepOf(typeId);
  return { id: newId(), typeId, type: s.type, label: s.title, description: '', position, isStart: s.type === 'trigger', config: JSON.parse(JSON.stringify(s.defaults || {})) };
}

const HANDLES = { condition: [{ id: 'output-true', label: 'Yes', tone: 'yes' }, { id: 'output-false', label: 'No', tone: 'no' }] };
const ONE = [{ id: 'output', label: '' }];
export const START_ID = 'start-here';

/** Saved graph → what FlowCanvas draws. */
export function canvasNodes(nodes, look, results = {}) {
  const drawn = nodes.map((n) => {
    const s = stepOf(n.typeId);
    const custom = n.label && n.label !== s?.title;
    return {
      id: n.id, x: n.position?.x || 0, y: n.position?.y || 0,
      kind: n.type === 'trigger' ? 'start' : n.type === 'condition' ? 'condition' : 'step',
      icon: s?.icon, tint: s?.tint, eyebrow: n.type === 'trigger' ? 'Starts when' : custom ? s?.title : undefined,
      title: (n.type === 'trigger' ? s?.title : n.label || s?.title) || 'Unknown step', body: s?.summary(n.config || {}, look) || s?.description,
      problem: results[n.id] ? null : problemOf(n, nodes), result: results[n.id], handles: HANDLES[n.type] || ONE,
    };
  });
  if (!triggerIn(nodes)) {
    const top = nodes.length ? Math.min(...nodes.map((n) => n.position?.y || 0)) - 188 : 0;
    drawn.unshift({ id: START_ID, x: nodes[0]?.position?.x || 0, y: top, kind: 'start', icon: Hand, tint: 'accent', placeholder: true, title: 'Choose what starts this', body: 'Pick a start from the list, or tell Nexa what you need.', handles: ONE });
  }
  return drawn;
}
export const canvasEdges = (edges) => edges.map((e, i) => ({ id: e.id || `e-${i}`, source: e.sourceNodeId, handle: e.sourceHandle || 'output', target: e.targetNodeId }));

/** One line for a step after a test or a run: what it did, in words. */
export function resultText(step) {
  if (step.error) return step.error;
  const o = step.output || {};
  if ('branch' in o) return o.result ? 'Yes' : 'No';
  if (o.available === false) return o.note || 'Not connected yet, so nothing would be sent.';
  const first = [
    o.wouldSend && o.subject && `Would email ${[].concat(o.to || []).join(', ') || 'nobody (no address found)'}`, o.channel === 'whatsapp' && `Would send: ${o.text || 'the template'}`,
    o.wouldCreateTask && `Would add “${o.wouldCreateTask}”`, o.wouldSet && `Would change ${Object.entries(o.wouldSet).map(([k, v]) => `${k} to ${v}`).join(', ')}`,
    o.wouldAssign && 'Would change the owner', o.wouldAddNote && `Would note “${o.wouldAddNote}”`, o.wouldCreateProject && `Would create “${o.wouldCreateProject}”`,
    o.wouldEnrol && `Would add ${o.wouldEnrol}`, o.wouldReply && `Would reply “${o.wouldReply}”`, o.wouldTakeOver && 'Nexa would take over the chat', o.wouldNotify && `Would notify: ${o.message}`,
    o.wouldWait && `Would wait ${o.wouldWait}`, o.wouldCall && `Would call ${o.wouldCall}`, o.resumeAt && `Continues ${new Date(o.resumeAt).toLocaleString()}`,
    o.note, step.status === 'succeeded' && 'Done', step.status === 'would_run' && 'Would run',
  ].find(Boolean);
  return first || step.status;
}
const TONE = { succeeded: 'ok', would_run: 'ok', waiting: 'wait', running: 'wait', queued: 'wait', failed: 'fail', would_fail: 'fail', skipped: 'wait' };

/** Steps of a test or a run → what the canvas shows: { results: { nodeId: … }, lit: Set of line ids }. */
export function traceOf(steps, nodes, edges) {
  const results = {};
  const answer = {};
  for (const s of steps || []) {
    results[s.nodeId] = { status: s.output?.available === false ? 'wait' : TONE[s.status] || 'ok', text: resultText(s) };
    if (s.output && 'branch' in s.output) answer[s.nodeId] = `output-${s.output.branch}`;
  }
  const trig = triggerIn(nodes);
  const reached = (id) => id === trig?.id || Boolean(results[id]);
  const lit = new Set(canvasEdges(edges).filter((e) => reached(e.source) && results[e.target] && (!answer[e.source] || answer[e.source] === e.handle)).map((e) => e.id));
  return { results, lit };
}
