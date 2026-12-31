'use strict';

/**
 * Grow G8 (SaaS only): the WhatsApp thread of a lead / contact / deal, read and answered from the Grow record.
 * It adds no messaging logic of its own: conversations, the 24h window (C5), consent (C20), the claim-before-reply rule
 * (C6), the outbound queue and the lead timeline (C9) are all Connect's. This file only resolves "which chat belongs to
 * this record" and calls those. Every query carries the organization id.
 */
const I = require('./connect-inbox');
const X = require('./connect-inbox-ext');
const providers = require('./connect-providers');
const consent = require('./connect-consent');
const { normalizePhone } = require('./connect-phone');
const { getOrgAccess } = require('./saas-access');

const UID = { lead: 'api::lead-company.lead-company', contact: 'api::contact.contact', deal: 'api::deal.deal', channel: I.UID.channel, conversation: I.UID.conversation, message: I.UID.message };
const q = (uid) => strapi.db.query(uid);
const fail = (status, message, code, details) => Object.assign(new Error(message), { status, code, details });
const idOf = (v) => (v && typeof v === 'object' ? v.id : v) ?? null;
const personName = (c) => [c?.firstName, c?.lastName].filter((x) => x && x !== '-').join(' ').trim();
const PAGE = 50;

/** Lead / contact / deal of this org (404 for another org's id) -> the contacts whose chats belong to it and the number to use. */
async function resolve(orgId, { leadCompanyId, contactId, dealId, phone: rawPhone }) {
  if (rawPhone) { // a workflow can name a number instead of a record
    const number = normalizePhone(rawPhone);
    if (!number) throw fail(400, `Not a phone number: ${String(rawPhone).slice(0, 40)}`, 'BAD_PHONE');
    const { contact } = await I.matchOrCreateContact({ orgId, channelType: 'whatsapp', externalContactId: number, profileName: number });
    return { lead: null, deal: null, contacts: [contact], phone: number, label: personName(contact) || number };
  }
  let lead = null;
  let deal = null;
  let contacts = [];
  if (dealId) {
    deal = await q(UID.deal).findOne({ where: { id: dealId, organization: orgId }, populate: { leadCompany: true, contact: true } });
    if (!deal) throw fail(404, 'Deal not found', 'NOT_FOUND');
    lead = deal.leadCompany || null;
    if (deal.contact) contacts = [deal.contact];
  } else if (contactId) {
    const c = await q(UID.contact).findOne({ where: { id: contactId, organization: orgId }, populate: { leadCompany: true } });
    if (!c) throw fail(404, 'Contact not found', 'NOT_FOUND');
    contacts = [c];
    lead = c.leadCompany || null;
  } else if (leadCompanyId) {
    lead = await q(UID.lead).findOne({ where: { id: leadCompanyId, organization: orgId } });
    if (!lead) throw fail(404, 'Lead not found', 'NOT_FOUND');
  } else {
    throw fail(400, 'Choose a lead, contact or deal', 'NO_TARGET');
  }
  if (!contacts.length && lead) contacts = await q(UID.contact).findMany({ where: { organization: orgId, leadCompany: lead.id }, orderBy: { id: 'asc' }, limit: 50 });
  const withPhone = contacts.find((c) => normalizePhone(c.phone));
  const phone = normalizePhone(withPhone?.phone) || normalizePhone(lead?.phone) || null;
  const label = personName(withPhone || contacts[0]) || lead?.companyName || deal?.name || 'customer';
  return { lead, deal, contacts, phone, label };
}

const whatsappChannels = (orgId) => q(UID.channel).findMany({ where: { organization: orgId, type: 'whatsapp', status: 'active' }, orderBy: { id: 'asc' } });

/** Chats on this org's WhatsApp channels with the record's contacts, newest first, limited to what this member may open. */
async function conversationsFor(orgId, { contacts, channels, role, userId }) {
  if (!contacts.length || !channels.length) return [];
  const rows = await q(UID.conversation).findMany({
    where: { organization: orgId, contact: { id: { $in: contacts.map((c) => c.id) } }, channel: { id: { $in: channels.map((c) => c.id) } } },
    populate: I.CONV_POPULATE, orderBy: { lastMessageAt: 'desc' }, limit: 20,
  });
  return rows.filter((c) => X.canSee(role, userId, c));
}

async function connectAccess(orgId) {
  try {
    return (await getOrgAccess(strapi, orgId))?.connect?.access || 'none';
  } catch {
    return 'none';
  }
}

async function consentView(orgId, contact, channel) {
  if (!contact || !channel) return null;
  const [free, tpl] = await Promise.all([
    consent.canSendMessage({ org: orgId, contact, channel, category: 'service' }),
    consent.canSendMessage({ org: orgId, contact, channel, category: 'marketing' }),
  ]);
  return { status: free.status, optedOut: free.status === 'opted_out', canFreeForm: free.allowed, canTemplate: tpl.allowed, reason: free.allowed ? tpl.reason || null : free.reason || null };
}

/**
 * What the panel needs in one call.
 * state: no_connect | connect_locked | no_channel | no_phone | ready
 * Nothing is created here; a record with no chat yet is `ready` with `conversation: null` (first message must be a template).
 */
async function getThread({ orgId, role, userId, target, before = null }) {
  const r = await resolve(orgId, target);
  const base = { record: { label: r.label, phone: r.phone }, conversation: null, messages: [], hasMore: false, nextBefore: null, serviceWindow: { required: true, open: false, expiresAt: null }, consent: null, canSend: false };
  const access = await connectAccess(orgId);
  if (access === 'none') return { ...base, state: 'no_connect' };
  if (access === 'locked') return { ...base, state: 'connect_locked' };
  const channels = await whatsappChannels(orgId);
  if (!channels.length) return { ...base, state: 'no_channel' };
  const convs = await conversationsFor(orgId, { contacts: r.contacts, channels, role, userId });
  const conv = convs[0] || null;
  if (!conv && !r.phone) return { ...base, state: 'no_phone' };
  const canSend = access !== 'read_only';
  if (!conv) {
    const contact = r.contacts.find((c) => normalizePhone(c.phone)) || r.contacts[0] || null;
    return { ...base, state: 'ready', canSend, channel: { id: channels[0].id, name: channels[0].name }, consent: await consentView(orgId, contact, channels[0]) };
  }
  const where = { organization: orgId, conversation: conv.id };
  if (before) where.id = { $lt: before };
  const rows = await q(UID.message).findMany({ where, populate: { sentBy: true, conversation: true }, orderBy: { id: 'desc' }, limit: PAGE + 1 });
  const hasMore = rows.length > PAGE;
  const page = rows.slice(0, PAGE).reverse();
  return {
    ...base, state: 'ready', canSend,
    conversation: I.serializeConversation(conv), conversations: convs.map((c) => ({ id: c.id, status: c.status, lastMessageAt: c.lastMessageAt || null })),
    messages: page.map(I.serializeMessage), hasMore, nextBefore: hasMore ? page[0]?.id : null,
    serviceWindow: providers.serviceWindow(conv), consent: await consentView(orgId, conv.contact, conv.channel), channel: { id: conv.channel.id, name: conv.channel.name },
  };
}

/** The chat to write into: the record's existing one, or a new one for the record's number (contact matched by phone, never duplicated). */
async function ensureConversation({ orgId, role, userId, resolved, channels }) {
  const existing = (await conversationsFor(orgId, { contacts: resolved.contacts, channels, role, userId }))[0];
  if (existing) return existing;
  if (!resolved.phone) throw fail(400, 'This record has no phone number to message', 'NO_PHONE');
  const channel = channels[0];
  const { contact } = await I.matchOrCreateContact({ orgId, channelType: 'whatsapp', externalContactId: resolved.phone, profileName: resolved.label });
  if (resolved.lead && !idOf(contact.leadCompany)) await q(UID.contact).update({ where: { id: contact.id }, data: { leadCompany: resolved.lead.id } });
  return X.withLock(`conv:${orgId}:${channel.id}:${contact.id}`, async () => {
    let conv = await q(UID.conversation).findOne({ where: { organization: orgId, channel: channel.id, contact: contact.id, status: { $in: ['open', 'pending'] } }, orderBy: { id: 'desc' } });
    if (!conv) {
      conv = await q(UID.conversation).create({ data: { organization: orgId, channel: channel.id, contact: contact.id, status: 'open', tags: [], unreadCount: 0, externalContactId: resolved.phone.replace(/^\+/, '') } });
      conv = (await X.onNewConversation(orgId, conv)) || conv;
    }
    const full = await I.loadConversation(orgId, conv.id);
    if (!X.canSee(role, userId, full)) throw fail(403, 'This chat is assigned to someone else', 'NOT_YOUR_CHAT');
    return full;
  });
}

/** Template from the client: Connect's consent gate treats an unknown category as marketing, so the client's own category is dropped. */
function cleanTemplate(t) {
  if (!t || typeof t !== 'object' || !t.id) throw fail(400, 'Choose an approved template', 'TEMPLATE_REQUIRED');
  return { id: String(t.id).slice(0, 120), name: t.name ? String(t.name).slice(0, 120) : undefined, language: t.language ? String(t.language).slice(0, 20) : undefined, params: Array.isArray(t.params) ? t.params.slice(0, 20).map((p) => String(p ?? '').slice(0, 1024)) : [] };
}

function cleanMedia(m) {
  if (!m || typeof m !== 'object') return null;
  if (!/^https:\/\//i.test(String(m.url || ''))) throw fail(400, 'Attachments must be a public https URL', 'BAD_MEDIA');
  return { kind: ['image', 'video', 'audio', 'document'].includes(m.kind) ? m.kind : 'document', url: String(m.url), filename: m.filename ? String(m.filename).slice(0, 200) : undefined, caption: m.caption ? String(m.caption).slice(0, 1024) : undefined };
}

/**
 * Reply from the record. Free-form text / attachment only inside the 24h window (C5 answers 422 otherwise),
 * a template any time. Opted-out contacts are refused by C20 (403). Someone else's claimed chat is 409 (C6).
 * `automated` (workflows, P6): the chat is not claimed, the message is marked as sent by the system, and `templateId`
 * is used on its own when the 24h window is closed.
 */
async function send({ orgId, userId, role, target, type = 'text', body, template, media, automated = null, templateId = null }) {
  const access = await connectAccess(orgId);
  if (access === 'none') throw fail(409, 'Your organization has not added Fudge Connect yet', 'NO_CONNECT');
  if (access === 'locked' || access === 'read_only') throw fail(402, 'Fudge Connect is locked or read-only until you choose a plan', 'CONNECT_LOCKED');
  const channels = await whatsappChannels(orgId);
  if (!channels.length) throw fail(409, 'Connect a WhatsApp number in Fudge Connect first', 'NO_CHANNEL');
  const resolved = await resolve(orgId, target);
  const kind = type === 'template' ? 'template' : media ? 'media' : 'text';
  const message = kind === 'template' ? { type: 'template', template: cleanTemplate(template), body: body ? String(body) : undefined, media: cleanMedia(media) || undefined }
    : kind === 'media' ? { type: 'media', media: cleanMedia(media), body: body ? String(body) : undefined }
      : { type: 'text', body: String(body ?? '') };
  const conv = await ensureConversation({ orgId, role, userId, resolved, channels });
  if (automated) {
    const open = providers.serviceWindow(conv).open;
    const built = templateId && (!open || !String(body || '').trim()) ? await require('./connect-whatsapp/templates').buildMessage(orgId, templateId, conv) : message;
    const msg = await I.queueOutboundMessage({ orgId, conversation: conv, userId: null, message: { ...built, sender: 'system', aiMeta: automated } });
    return { messageId: msg.id, conversationId: conv.id, sentAs: built.type };
  }
  const claim = await X.claimForReply({ orgId, conversationId: conv.id, userId, role });
  if (!claim.ok) throw fail(409, claim.message, 'CLAIMED', { assignee: claim.assignee });
  if (claim.claimed) conv.assignee = { id: userId };
  // Tie the chat to this record (C9 adopts the lead, backfills the contact and writes the timeline entry for this message).
  const crm = conv.metadata?.crm || {};
  if ((resolved.lead && crm.leadCompanyId !== resolved.lead.id) || (resolved.deal && crm.dealId !== resolved.deal.id)) {
    await require('./connect-crm-sync').linkRecord({ orgId, conversationId: conv.id, userId, leadCompanyId: resolved.lead?.id, dealId: resolved.deal?.id });
  }
  const msg = await I.queueOutboundMessage({ orgId, conversation: conv, userId, message });
  return { message: I.serializeMessage({ ...msg, conversation: { id: conv.id } }), conversationId: conv.id, claimed: claim.claimed };
}

module.exports = { resolve, getThread, send, whatsappChannels, ensureConversation };
