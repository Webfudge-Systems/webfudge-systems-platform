'use strict';

/**
 * AI workflow draft (P6 on the P5 foundation). Plain words in → a canvas graph out for the user to review.
 * With a current graph it changes that workflow instead of starting over. Nothing is saved or switched on here;
 * credits are metered through ai.clientFor like every Fudge Nexa call.
 */
const { generateObject } = require('@webfudge/ai');
const ai = require('../ai');
const { ACTIONS } = require('./actions');
const { TRIGGER_EVENT, EVENTS } = require('./events');
const { triggerOf, stepProblems } = require('./graph');

const FEATURE = 'grow.workflow_draft';
const TRIGGER_KEYS = {
  trigger_lead_created: 'source, segment', trigger_deal_updated: 'field(stage|value|priority), fromStage, toStage', trigger_deal_stage_changed: 'fromStage, toStage', trigger_task_overdue: 'priority(low|medium|high)',
  trigger_message_received: 'channel(whatsapp|webchat|instagram|messenger|email|sms), keywords(comma separated words that must appear)', trigger_conversation_created: 'channel', trigger_conversation_status_changed: 'status(open|pending|resolved)',
};
const CONFIG_KEYS = {
  action_send_email: 'to("owner", "customer" or addresses), subject, body', action_create_task: 'title, description, assignedTo(user id, empty = record owner), dueInDays, priority(low|medium|high)', action_update_deal: 'field(stage|value|priority), value',
  action_update_lead: 'field(status|source|segment|city|nextConnectDate in days), value',
  action_assign_user: 'assignedTo(user id, or "rules" to use assignment rules), recordType(deal|lead|contact|task)', action_add_note: 'content, recordType(deal|lead|contact|task)', action_notify: 'assignedTo(user id, empty = record owner), message', action_create_project: 'name, templateKey(optional)',
  action_send_whatsapp: 'to("customer" or a phone number), body', action_reply_chat: 'body (fixed reply in the chat that started this)', action_ai_chat: 'goal (the AI takes over the chat and talks like a teammate until this is done or it needs a person)',
  action_enroll_cadence: 'cadenceId', utility_delay: 'duration, unit(minutes|hours|days|weeks)', utility_webhook: 'url, method, headers, body',
  condition_if_else: 'match(all|any), rules([{field(e.g. deal.value, deal.stage, lead.source, lead.status, contact.email, message.text), operator(equals|not_equals|contains|contains_any|not_contains|greater_than|less_than|is_empty|is_not_empty), value}])',
};

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['name', 'trigger', 'steps'],
  properties: {
    name: { type: 'string' },
    trigger: { type: 'object', additionalProperties: false, required: ['typeId'], properties: { typeId: { type: 'string' }, config: { type: 'object' } } },
    steps: {
      type: 'array', maxItems: 20,
      items: {
        type: 'object', additionalProperties: false, required: ['typeId'],
        properties: {
          id: { type: 'string', description: 'short id such as s1' }, typeId: { type: 'string' }, label: { type: 'string' }, config: { type: 'object' },
          after: { type: 'string', description: 'id of the step this one follows; empty = the step listed just before' },
          branch: { type: 'string', enum: ['yes', 'no', ''], description: 'when it follows a condition: which answer leads here' },
          afterCondition: { type: 'string', enum: ['true', 'false', ''] },
        },
      },
    },
  },
};

/** Keep only settings the step understands ("title, dueInDays(…)" → title, dueInDays). */
const keysOf = (spec = '') => new Set(spec.replace(/\([^()]*(\([^()]*\)[^()]*)*\)/g, '').split(',').map((k) => k.trim()).filter(Boolean));
function pickConfig(typeId, config, isTrigger) {
  const keys = keysOf((isTrigger ? TRIGGER_KEYS : CONFIG_KEYS)[typeId]);
  if (typeId === 'condition_if_else') ['field', 'operator', 'value'].forEach((k) => keys.add(k));
  return Object.fromEntries(Object.entries(config && typeof config === 'object' ? config : {}).filter(([k]) => keys.has(k)));
}

/** Validate/normalize the model output into canvas nodes + edges (unknown steps dropped). Steps follow each other unless `after` says otherwise. */
function toGraph(draft) {
  const nodes = [];
  const edges = [];
  const trigId = draft?.trigger?.typeId;
  if (!TRIGGER_EVENT[trigId]) return null;
  const mk = (typeId, type, label, config, i) => ({ id: `n${i}`, typeId, type, label, description: '', config: pickConfig(typeId, config, type === 'trigger'), position: { x: 360, y: 60 + i * 140 }, isStart: i === 0 });
  nodes.push(mk(trigId, 'trigger', EVENTS[TRIGGER_EVENT[trigId]], draft.trigger.config, 0));
  const placed = {}; // draft id → { id, cond }
  let prev = { id: 'n0', cond: false };
  let lastCond = null;
  for (const s of draft.steps || []) {
    const cond = s.typeId === 'condition_if_else';
    if (!cond && !ACTIONS[s.typeId]) continue;
    const i = nodes.length;
    const no = s.branch === 'no' || s.afterCondition === 'false';
    const from = placed[s.after] || (no && lastCond) || prev;
    nodes.push(mk(s.typeId, cond ? 'condition' : s.typeId.startsWith('utility_') ? 'utility' : 'action', String(s.label || ACTIONS[s.typeId]?.label || 'Check').slice(0, 120), s.config, i));
    edges.push({ id: `e${i}`, sourceNodeId: from.id, sourceHandle: !from.cond ? 'output' : no ? 'output-false' : 'output-true', targetNodeId: `n${i}`, targetHandle: 'input' });
    prev = { id: `n${i}`, cond };
    if (cond) lastCond = prev;
    if (s.id) placed[s.id] = prev;
  }
  return nodes.length > 1 ? { nodes, edges } : null;
}

/** The current canvas in the same words the model answers in, so it can change it. */
function toDraft(graph) {
  const trig = triggerOf(graph);
  const from = Object.fromEntries((graph?.edges || []).map((e) => [e.targetNodeId, e]));
  return {
    trigger: trig ? { typeId: trig.typeId, config: trig.config } : null,
    steps: (graph?.nodes || []).filter((n) => n.typeId && n.type !== 'trigger').map((n) => {
      const e = from[n.id];
      return { id: n.id, typeId: n.typeId, label: n.label, config: n.config, after: e && e.sourceNodeId !== trig?.id ? e.sourceNodeId : '', branch: { 'output-true': 'yes', 'output-false': 'no' }[e?.sourceHandle] || '' };
    }),
  };
}

/** Real people, statuses and cadences, so a draft can say "assign to Asha" and mean it. */
async function orgFacts(strapi, orgId) {
  const members = await strapi.entityService.findMany('api::organization-user.organization-user', { filters: { organization: orgId, isActive: true }, populate: { user: { fields: ['id', 'firstName', 'lastName', 'username'] } }, limit: 60 });
  const cadences = await strapi.entityService.findMany('api::crm-cadence.crm-cadence', { filters: { organization: orgId, status: { $ne: 'archived' } }, fields: ['id', 'name'], limit: 30 });
  const statuses = await require('../crm-pipeline').leadStatusKeys(strapi, orgId);
  const people = members.map((m) => m.user).filter(Boolean).map((u) => `${u.id}: ${[u.firstName, u.lastName].filter(Boolean).join(' ') || u.username}`);
  return [`Teammates (user id: name): ${people.join(', ') || 'none'}.`, `Lead statuses: ${statuses.join(', ')}. Deal stages: discovery, prospect, proposal, negotiation, won, lost.`, cadences.length ? `Cadences (id: name): ${cadences.map((c) => `${c.id}: ${c.name}`).join(', ')}.` : 'There are no cadences.'];
}

async function generateDraft(strapi, ctx, prompt, current = null) {
  const text = String(prompt || '').trim().slice(0, 2000);
  if (!text) throw Object.assign(new Error('Describe what the workflow should do.'), { code: 'AI_BAD_REQUEST', status: 400 });
  const editing = current?.nodes?.some((n) => n.typeId);
  const system = [
    'You design CRM automation workflows. Reply with JSON only.',
    `Triggers (typeId → event; config keys): ${Object.entries(TRIGGER_EVENT).map(([k, v]) => `${k} (${EVENTS[v]}${TRIGGER_KEYS[k] ? `; ${TRIGGER_KEYS[k]}` : ''})`).join('; ')}.`,
    `Steps (typeId: config keys): ${Object.entries(CONFIG_KEYS).map(([k, v]) => `${k}: ${v}`).join(' | ')}.`,
    'Text fields may use {{contact.firstName}}, {{contact.companyName}}, {{lead.companyName}}, {{deal.name}}, {{deal.value}}, {{task.name}}, {{message.text}}, but only for records the trigger has. Chat steps (action_reply_chat, action_ai_chat) need a chat trigger.',
    'Fill in every config key a step needs, with ready-to-use wording. Give each step a short label in plain words. After a condition set `after` to its id and `branch` to yes or no. Keep it as short as the request allows; only use listed typeIds.',
    ...(await orgFacts(strapi, ctx.state.orgId)),
    editing ? 'You are changing an existing workflow. Return the whole workflow after the change and keep everything the user did not ask to change, including ids.' : '',
  ].filter(Boolean).join('\n');
  const user = editing ? `CURRENT WORKFLOW:\n${JSON.stringify(toDraft(current)).slice(0, 12000)}\n\nCHANGE:\n${text}` : text;
  const out = await generateObject(ai.clientFor(strapi, ctx), { system, prompt: user, schema: SCHEMA, task: 'extract', feature: FEATURE, maxAttempts: 2, metadata: { subjectType: 'workflow_draft' } });
  const graph = toGraph(out.object);
  if (!graph) throw Object.assign(new Error('Fudge Nexa could not turn that into a workflow. Try describing the trigger and the steps.'), { code: 'AI_INVALID_OUTPUT', status: 502 });
  return { name: String(out.object.name || 'AI workflow').slice(0, 120), graph, unfinished: stepProblems(graph), creditsUsed: out.credits, credits: await ai.creditStatus(strapi, ctx.state.orgId) };
}

module.exports = { generateDraft, toGraph, toDraft };
