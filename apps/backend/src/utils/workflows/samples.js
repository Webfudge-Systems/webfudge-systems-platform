'use strict';

/**
 * What "Run test" feeds a workflow: the newest matching record of the organization, so the preview shows real names,
 * shaped so the trigger's own settings accept it. A made-up example is used when there is nothing yet.
 */
const { triggerOf, triggerEventOf } = require('./graph');
const { words } = require('./events');

const idOf = (v) => (v && typeof v === 'object' ? v.id : v) ?? null;
const set = (v) => (v && v !== 'any' ? v : null);

async function samplePayload(strapi, orgId, graph, userId) {
  const event = triggerEventOf(graph);
  const cfg = triggerOf(graph)?.config || {};
  const newest = async (uid, where = {}, populate = { assignedTo: true }) => strapi.db.query(uid).findOne({ where: { organization: orgId, ...where }, populate, orderBy: { id: 'desc' } }).catch(() => null);
  const out = (payload, label, real) => ({ payload, label, real: Boolean(real) });

  if (event === 'lead.created') {
    const l = (set(cfg.source) && (await newest('api::lead-company.lead-company', { source: cfg.source }))) || (await newest('api::lead-company.lead-company'));
    const lead = l ? { id: l.id, companyName: l.companyName, status: l.status, email: l.email, assignedTo: idOf(l.assignedTo) ?? userId } : { id: 0, companyName: 'Acme Test Co', status: 'NEW', email: 'lead@example.com', phone: '+919800000000', assignedTo: userId };
    return out({ lead: { ...lead, source: set(cfg.source) || l?.source || 'WEBSITE', segment: cfg.segment || l?.segment || '' } }, lead.companyName, l);
  }
  if (event === 'task.overdue') {
    const t = await newest('api::task.task', { status: { $notIn: ['COMPLETED', 'CANCELLED'] } }, { assignee: true });
    const task = t ? { id: t.id, name: t.name, status: t.status, priority: t.priority, assignedTo: idOf(t.assignee) ?? userId } : { id: 0, name: 'Send proposal', status: 'ACTIVE', priority: 'high', assignedTo: userId };
    return out({ task: { ...task, priority: set(cfg.priority) || task.priority } }, task.name, t);
  }
  if (event && /^(message|conversation|lead\.linked)/.test(event)) {
    const c = await newest('api::connect.conversation', {}, { contact: { populate: { leadCompany: true } }, channel: true });
    const contact = c?.contact ? {} : { contact: { id: 0, name: 'Priya Nair', firstName: 'Priya', lastName: 'Nair', email: 'priya@example.com', phone: '+919800000000', assignedTo: userId } };
    const channel = set(cfg.channel) || c?.channel?.type || 'whatsapp';
    const conversation = { id: c?.id || 0, channel, contactId: idOf(c?.contact), status: set(cfg.status) || c?.status || 'open' };
    const label = [c?.contact?.firstName, c?.contact?.lastName].filter((x) => x && x !== '-').join(' ') || 'Priya Nair';
    const payload = { ...contact, conversation };
    if (event === 'message.received') payload.message = { id: 0, conversationId: conversation.id, channel, contactId: conversation.contactId, text: words(cfg.keywords).length ? `Hi, can you tell me about ${words(cfg.keywords)[0]}?` : 'Hi, I need a quote' };
    if (event === 'conversation.sentiment_alert') Object.assign(conversation, { sentiment: 'negative', urgent: true });
    if (event === 'lead.linked' && !idOf(c?.contact?.leadCompany)) payload.lead = { id: 0, companyName: 'Acme Test Co', status: 'NEW', source: 'WEBSITE', assignedTo: userId };
    return out(payload, label, c);
  }
  const d = await newest('api::deal.deal', {}, { assignedTo: true, leadCompany: true });
  const deal = d ? { id: d.id, name: d.name, value: d.value, priority: d.priority, assignedTo: idOf(d.assignedTo) ?? userId, leadCompany: idOf(d.leadCompany) } : { id: 0, name: 'Acme website redesign', value: 250000, priority: 'medium', assignedTo: userId };
  const stage = event === 'deal.won' ? 'won' : set(cfg.toStage) || d?.stage || 'proposal';
  return out({ deal: { ...deal, stage }, previous: { stage: set(cfg.fromStage) || (stage === 'negotiation' ? 'proposal' : 'negotiation') }, changed: [set(cfg.field) || 'stage'] }, deal.name, d);
}

module.exports = { samplePayload };
