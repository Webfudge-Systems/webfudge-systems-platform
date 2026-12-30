'use strict';

/**
 * AI workflow draft (P6 on the P5 foundation). Plain text in → a canvas graph out for the user to review.
 * Nothing is saved or activated here; credits are metered through ai.clientFor like every Fudge Nexa call.
 */
const { generateObject } = require('@webfudge/ai');
const ai = require('../ai');
const { ACTIONS } = require('./actions');
const { TRIGGER_EVENT, EVENTS } = require('./events');

const FEATURE = 'grow.workflow_draft';
const CONFIG_KEYS = {
  action_send_email: 'to, subject, body', action_create_task: 'title, dueInDays, priority(low|medium|high)', action_update_deal: 'field(stage|value|priority), value',
  action_assign_user: 'assignedTo("rules" to use assignment rules), recordType(deal|lead|task)', action_add_note: 'content, recordType', action_create_project: 'name, templateKey(optional)',
  action_send_whatsapp: 'to, body', utility_delay: 'duration, unit(minutes|hours|days)', utility_webhook: 'url, method, body', action_enroll_cadence: 'cadenceId',
  condition_if_else: 'field(e.g. deal.value, deal.stage, lead.source), operator(equals|not_equals|contains|greater_than|less_than|is_empty|is_not_empty), value',
};

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['name', 'trigger', 'steps'],
  properties: {
    name: { type: 'string' },
    trigger: { type: 'object', additionalProperties: false, required: ['typeId'], properties: { typeId: { type: 'string' }, config: { type: 'object' } } },
    steps: { type: 'array', maxItems: 12, items: { type: 'object', additionalProperties: false, required: ['typeId'], properties: { typeId: { type: 'string' }, label: { type: 'string' }, config: { type: 'object' }, afterCondition: { type: 'string', enum: ['true', 'false', ''] } } } },
  },
};

/** Validate/normalize the model output into canvas nodes + edges (unknown ids dropped). Linear chain; a condition's next step goes on its true branch. */
function toGraph(draft) {
  const nodes = [];
  const edges = [];
  const trigId = draft?.trigger?.typeId;
  if (!TRIGGER_EVENT[trigId]) return null;
  const mk = (typeId, type, label, config, i) => ({ id: `n${i}`, typeId, type, label, description: '', iconName: type === 'trigger' ? 'Zap' : 'Circle', config: config || {}, position: { x: 360, y: 60 + i * 140 }, isStart: i === 0 });
  nodes.push(mk(trigId, 'trigger', 'Trigger', draft.trigger.config, 0));
  let prev = { id: 'n0', handle: 'output' };
  for (const s of draft.steps || []) {
    const isCond = s.typeId === 'condition_if_else';
    if (!isCond && !ACTIONS[s.typeId]) continue;
    const i = nodes.length;
    nodes.push(mk(s.typeId, isCond ? 'condition' : s.typeId.startsWith('utility_') ? 'utility' : 'action', s.label || ACTIONS[s.typeId]?.label || 'If / Else', s.config, i));
    edges.push({ id: `e${i}`, sourceNodeId: prev.id, sourceHandle: prev.handle, targetNodeId: `n${i}`, targetHandle: 'input' });
    prev = { id: `n${i}`, handle: isCond ? 'output-true' : 'output' };
  }
  return nodes.length > 1 ? { nodes, edges } : null;
}

async function generateDraft(strapi, ctx, prompt) {
  const text = String(prompt || '').trim().slice(0, 2000);
  if (!text) throw Object.assign(new Error('Describe what the workflow should do.'), { code: 'AI_BAD_REQUEST', status: 400 });
  const system = [
    'You design CRM automation workflows. Reply with JSON only.',
    `Triggers (typeId → event): ${Object.entries(TRIGGER_EVENT).map(([k, v]) => `${k} (${EVENTS[v]})`).join('; ')}.`,
    `Steps (typeId: config keys): ${Object.entries(CONFIG_KEYS).map(([k, v]) => `${k}: ${v}`).join(' | ')}.`,
    'Text fields may use {{deal.name}}, {{deal.value}}, {{lead.companyName}}, {{task.name}}, {{message.text}}. Keep it short; only use listed typeIds.',
  ].join('\n');
  const out = await generateObject(ai.clientFor(strapi, ctx), { system, prompt: text, schema: SCHEMA, task: 'extract', feature: FEATURE, maxAttempts: 2, metadata: { subjectType: 'workflow_draft' } });
  const graph = toGraph(out.object);
  if (!graph) throw Object.assign(new Error('Fudge Nexa could not turn that into a workflow. Try describing the trigger and the steps.'), { code: 'AI_INVALID_OUTPUT', status: 502 });
  return { name: String(out.object.name || 'AI workflow').slice(0, 120), graph, creditsUsed: out.credits, credits: await ai.creditStatus(strapi, ctx.state.orgId) };
}

module.exports = { generateDraft, toGraph };
