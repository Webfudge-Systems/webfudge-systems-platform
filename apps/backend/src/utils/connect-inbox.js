'use strict';

/**
 * Connect (C2): contact matching, inbound ingestion, outbound queueing, serializers.
 * Every query carries the organization id. No provider is called here (adapters: C4/C5).
 */
const { normalizePhone, normalizeEmail } = require('./connect-phone');
const { decryptCredentials, maskCredentials } = require('./connect-crypto');
const realtime = require('./connect-realtime');
const ext = require('./connect-inbox-ext');
const providers = require('./connect-providers'); // C5: channel adapters (WhatsApp / Gupshup)

const UID = {
  channel: 'api::connect.channel',
  conversation: 'api::connect.conversation',
  message: 'api::connect.message',
  identity: 'api::connect.contact-identity',
  contact: 'api::contact.contact',
};
const USER_FIELDS = ['id', 'username', 'firstName', 'lastName', 'email'];

// ---- tiny keyed mutex (single instance); DB unique keys cover the multi-instance case ----
const tails = new Map();
async function withLock(key, fn) {
  const prev = tails.get(key) || Promise.resolve();
  let release;
  const next = new Promise((r) => (release = r));
  const tail = prev.then(() => next);
  tails.set(key, tail);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (tails.get(key) === tail) tails.delete(key);
  }
}

const isUniqueError = (e) => /unique|duplicate|constraint/i.test(String(e?.message || e?.details?.errors?.[0]?.message || ''));
const q = (uid) => strapi.db.query(uid);
const orgOf = (v) => Number(v?.id ?? v);

// ---- contact matching -------------------------------------------------------------------
function identifiersFor(channelType, externalContactId, { email, phone, defaultCountry } = {}) {
  const out = [];
  const add = (kind, value) => value && !out.some((i) => i.kind === kind) && out.push({ kind, value });
  if (channelType === 'whatsapp' || channelType === 'sms') add('phone', normalizePhone(externalContactId, defaultCountry));
  else if (channelType === 'email') add('email', normalizeEmail(externalContactId));
  else if (channelType === 'instagram' || channelType === 'messenger') add(channelType, String(externalContactId || '').trim());
  else add(channelType, String(externalContactId || '').trim());
  add('phone', normalizePhone(phone, defaultCountry));
  add('email', normalizeEmail(email));
  return out;
}

const identityKey = (orgId, i) => `${orgId}:${i.kind}:${i.value}`;

async function findExistingContact(orgId, identifiers) {
  for (const i of identifiers) {
    const hit = await q(UID.identity).findOne({ where: { identityKey: identityKey(orgId, i) }, populate: { contact: true } });
    if (hit?.contact) return hit.contact;
  }
  for (const i of identifiers) {
    if (i.kind === 'email') {
      const c = await q(UID.contact).findOne({ where: { organization: orgId, email: { $eqi: i.value } } });
      if (c) return c;
    } else if (i.kind === 'phone') {
      // Stored phones are free-form ("+91 98765 43210"), so compare normalized values. Later lookups hit the identity table.
      const cands = await q(UID.contact).findMany({ where: { organization: orgId, phone: { $notNull: true } }, limit: 5000 });
      const c = cands.find((x) => normalizePhone(x.phone, i.defaultCountry) === i.value || normalizePhone(x.phone, 'IN') === i.value);
      if (c) return c;
    }
  }
  return null;
}

async function linkIdentities(orgId, contactId, identifiers) {
  for (const i of identifiers) {
    try {
      await q(UID.identity).create({ data: { kind: i.kind, value: i.value, identityKey: identityKey(orgId, i), contact: contactId, organization: orgId } });
    } catch (e) {
      if (!isUniqueError(e)) throw e; // already linked (possibly to another contact: first link wins)
    }
  }
}

function splitName(name, fallback) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstName: fallback, lastName: '-' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') || '-' };
}

/**
 * Find the Grow contact for this person or create one. Idempotent: the same phone / email / IG id
 * always resolves to the same contact, also under concurrent calls.
 * @returns {{contact: object, created: boolean}}
 */
async function matchOrCreateContact({ orgId, channelType, externalContactId, profileName, email, phone, defaultCountry = 'IN' }) {
  const identifiers = identifiersFor(channelType, externalContactId, { email, phone, defaultCountry }).map((i) => ({ ...i, defaultCountry }));
  if (!identifiers.length) throw new Error('Cannot identify the contact (invalid phone / email / id)');
  return withLock(`contact:${orgId}:${identifiers[0].kind}:${identifiers[0].value}`, async () => {
    let contact = await findExistingContact(orgId, identifiers);
    let created = false;
    if (!contact) {
      const primary = identifiers[0];
      const { firstName, lastName } = splitName(profileName, primary.value);
      const data = { firstName, lastName, source: String(channelType).toUpperCase(), organization: orgId };
      for (const i of identifiers) {
        if (i.kind === 'phone') data.phone = data.phone || i.value;
        if (i.kind === 'email') data.email = data.email || i.value;
      }
      contact = await strapi.entityService.create(UID.contact, { data });
      created = true;
    }
    await linkIdentities(orgId, contact.id, identifiers);
    return { contact, created };
  });
}

// ---- serializers (never include credentials) ----------------------------------------------
function serializeChannel(ch) {
  let fields = {};
  try {
    fields = ch.credentialsMeta?.fields || {};
  } catch {
    /* none */
  }
  return {
    id: ch.id,
    name: ch.name,
    type: ch.type,
    provider: ch.provider,
    externalId: ch.externalId,
    status: ch.status,
    credentials: { configured: Object.keys(fields).length > 0, fields },
    createdAt: ch.createdAt,
    updatedAt: ch.updatedAt,
  };
}

/** Used by the channel API when creating/updating: returns the columns to store. */
function credentialColumns(credentials, encryptFn) {
  return { credentialsEncrypted: encryptFn(credentials), credentialsMeta: { fields: maskCredentials(credentials) } };
}

/** Server-side only (provider adapters). */
const readChannelCredentials = (ch) => (ch.credentialsEncrypted ? decryptCredentials(ch.credentialsEncrypted) : {});

const userBrief = (u) => (u ? Object.fromEntries(USER_FIELDS.map((k) => [k, u[k]])) : null);

function serializeConversation(c) {
  return {
    id: c.id,
    status: c.status,
    tags: Array.isArray(c.tags) ? c.tags : [],
    slaDueAt: c.slaDueAt || null,
    firstResponseDueAt: c.firstResponseDueAt || null,
    firstRespondedAt: c.firstRespondedAt || null,
    resolutionDueAt: c.resolutionDueAt || null,
    resolvedAt: c.resolvedAt || null,
    sla: ext.slaView(c),
    lastMessageAt: c.lastMessageAt || null,
    lastInboundAt: c.lastInboundAt || null,
    serviceWindow: providers.serviceWindow(c), // C5: { required, open, expiresAt }
    lastMessagePreview: c.lastMessagePreview || null,
    subject: c.metadata?.email?.subject || null, // C12: e-mail thread subject
    unreadCount: c.unreadCount || 0,
    externalContactId: c.externalContactId || null,
    contact: c.contact ? { id: c.contact.id, firstName: c.contact.firstName, lastName: c.contact.lastName, phone: c.contact.phone, email: c.contact.email } : null,
    channel: c.channel ? { id: c.channel.id, name: c.channel.name, type: c.channel.type, provider: c.channel.provider } : null,
    assignee: userBrief(c.assignee),
    ctwa: require('./connect-ctwa').publicView(c.metadata?.ctwa), // C17: ad that started the chat
    sentiment: c.metadata?.sentiment ? { label: c.metadata.sentiment.label, urgent: Boolean(c.metadata.sentiment.urgent) } : null, // C15
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

function serializeMessage(m) {
  return {
    id: m.id,
    conversationId: m.conversation?.id ?? m.conversation ?? null,
    direction: m.direction,
    type: m.type,
    body: m.body,
    media: m.media || null,
    template: m.template || null,
    interactive: m.interactive || null,
    providerMessageId: m.providerMessageId || null,
    status: m.status,
    errorMessage: m.errorMessage || null,
    sentAt: m.sentAt,
    sentBy: userBrief(m.sentBy),
    sender: m.sender || (m.direction === 'outbound' ? 'agent' : null),
    aiMeta: m.aiMeta || null,
    email: m.email || null, // C12: { subject, messageId, from, to } for e-mail messages
    createdAt: m.createdAt,
  };
}

const CONV_POPULATE = { contact: true, channel: true, assignee: true };
const previewOf = (m) => String(m.body || (m.type !== 'text' ? `[${m.type}]` : '')).slice(0, 140);

async function loadConversation(orgId, id) {
  return q(UID.conversation).findOne({ where: { id, organization: orgId }, populate: CONV_POPULATE });
}

// ---- ingestion -----------------------------------------------------------------------------
/**
 * Provider adapters call this for every inbound message. Idempotent by (channel, providerMessageId).
 * @param {{org: object|number, channel: object, externalContactId: string, message: {type?, body?, media?, template?, interactive?, providerMessageId?, sentAt?, profileName?, email?, phone?}}} args
 */
async function ingestInboundMessage({ org, channel, externalContactId, message = {} }) {
  const orgId = orgOf(org);
  if (!orgId || !channel?.id) throw new Error('org and channel are required');
  const ch = await q(UID.channel).findOne({ where: { id: channel.id, organization: orgId } });
  if (!ch) throw new Error('Channel does not belong to this organization');
  const defaultCountry = org?.defaultCountry || org?.country || 'IN';
  const dedupeKey = message.providerMessageId ? `${ch.id}:${message.providerMessageId}` : null;

  if (dedupeKey) {
    const dup = await q(UID.message).findOne({ where: { dedupeKey }, populate: { conversation: true } });
    if (dup) return { duplicate: true, message: dup, conversation: await loadConversation(orgId, dup.conversation.id), contactCreated: false };
  }

  const { contact, created } = await matchOrCreateContact({
    orgId, channelType: ch.type, externalContactId, profileName: message.profileName, email: message.email, phone: message.phone, defaultCountry,
  });

  return withLock(`conv:${orgId}:${ch.id}:${contact.id}`, async () => {
    // C12 email threading: the adapter may name the thread (conversationId) or demand a new one (newConversation)
    let conv = message.conversationId
      ? await q(UID.conversation).findOne({ where: { id: message.conversationId, organization: orgId, channel: ch.id } })
      : message.newConversation ? null : await q(UID.conversation).findOne({
        where: { organization: orgId, channel: ch.id, contact: contact.id, status: { $in: ['open', 'pending'] } },
        orderBy: { id: 'desc' },
      });
    if (conv && conv.status === 'resolved') {
      await q(UID.conversation).update({ where: { id: conv.id }, data: { status: 'open', resolvedAt: null } }); // a reply on a resolved thread reopens it
      conv = { ...conv, status: 'open' };
    }
    let newConversation = false;
    if (!conv) {
      conv = await q(UID.conversation).create({
        data: { organization: orgId, channel: ch.id, contact: contact.id, status: 'open', tags: [], unreadCount: 0, externalContactId: String(externalContactId), ...(message.conversationMetadata ? { metadata: message.conversationMetadata } : {}) },
      });
      newConversation = true;
      conv = (await ext.onNewConversation(orgId, conv)) || conv; // C6: SLA due dates + optional round-robin
    }
    if (dedupeKey) {
      // re-check inside the lock: concurrent deliveries of the same provider message id
      const dup = await q(UID.message).findOne({ where: { dedupeKey }, populate: { conversation: true } });
      if (dup) return { duplicate: true, message: dup, conversation: await loadConversation(orgId, dup.conversation.id), contactCreated: false };
    }
    const type = ['text', 'media', 'template', 'interactive'].includes(message.type) ? message.type : 'text';
    const sentAt = message.sentAt ? new Date(message.sentAt) : new Date();
    let msg;
    try {
      msg = await q(UID.message).create({
        data: {
          organization: orgId, conversation: conv.id, channel: ch.id, direction: 'inbound', type, body: message.body ?? null,
          media: message.media ?? null, template: message.template ?? null, interactive: message.interactive ?? null,
          providerMessageId: message.providerMessageId ?? null, dedupeKey, status: 'delivered', sentAt, ...(message.emailMeta ? { email: message.emailMeta } : {}),
        },
      });
    } catch (e) {
      if (dedupeKey && isUniqueError(e)) {
        const dup = await q(UID.message).findOne({ where: { dedupeKey }, populate: { conversation: true } });
        return { duplicate: true, message: dup, conversation: await loadConversation(orgId, dup.conversation.id), contactCreated: false };
      }
      throw e;
    }
    await q(UID.conversation).update({
      where: { id: conv.id },
      data: { lastMessageAt: sentAt, lastInboundAt: sentAt, lastMessagePreview: previewOf(msg), unreadCount: (conv.unreadCount || 0) + 1 }, // lastInboundAt: C5 24h service window
    });
    if (message.referral) await require('./connect-ctwa').capture({ orgId, conversationId: conv.id, contactId: contact.id, referral: message.referral, sentAt }); // C17: CTWA ad referral, before the CRM sync reads it
    // C20: STOP / START keywords flip consent (no auto-reply; provider not wired yet)
    await require('./connect-consent').handleInboundKeyword({ orgId, contact, channelType: ch.type, message: msg }).catch((e) => strapi.log.warn(`[connect] keyword handling failed: ${e?.message || e}`));
    const full = await loadConversation(orgId, conv.id);
    realtime.publish(orgId, newConversation ? { type: 'conversation.created', conversation: serializeConversation(full) } : { type: 'conversation.updated', conversation: serializeConversation(full) });
    realtime.publish(orgId, { type: 'message.created', conversationId: conv.id, message: serializeMessage({ ...msg, conversation: { id: conv.id } }) });
    require('./grow-sdr').onInbound(strapi, { orgId, conversationId: conv.id, messageId: msg.id }); // G12 AI SDR (only acts when this chat has an active SDR run)
    let flowRun = null;
    try { flowRun = require('./connect-flows').schedule({ orgId, conversationId: conv.id, message: msg }); } catch { /* C13: flows never break ingestion */ }
    require('./connect-ai/agent').onInbound(strapi, { orgId, conversationId: conv.id, messageId: msg.id, after: flowRun }); // C14 AI agent (fire and forget, checks automation.handler once the flow is done)
    require('./connect-ai/features').onInbound(strapi, { orgId, conversationId: conv.id, messageId: msg.id }); // C15 sentiment + alerts (free heuristic, fire and forget)
    require('./workflows').emit(strapi, 'message.received', { orgId, eventId: `message.received:${msg.id}`, payload: { message: { id: msg.id, conversationId: conv.id, channel: ch.type, text: msg.body || '', contactId: contact.id } } }); // P6
    if (newConversation) require('./workflows').emit(strapi, 'conversation.created', { orgId, eventId: `conversation.created:${conv.id}`, payload: { conversation: { id: conv.id, channel: ch.type, contactId: contact.id } } }); // P6
    require('./connect-crm-sync').afterMessage({ orgId, conversationId: conv.id, direction: 'inbound' }); // C9: lead, timeline, score (non-blocking)
    return { duplicate: false, message: msg, conversation: full, contactCreated: created };
  });
}

/** Outbound: only records a `queued` message. Sending is done by provider adapters later (C4/C5). */
async function queueOutboundMessage({ orgId, conversation, userId, message = {} }) {
  const type = ['text', 'media', 'template', 'interactive'].includes(message.type) ? message.type : 'text';
  if (type === 'text' && !String(message.body || '').trim()) throw Object.assign(new Error('body is required'), { status: 400 });
  // C20: the single consent gate; throws 403 for a blocked recipient (category is derived server-side)
  await providers.beforeQueue({ orgId, conversation, message: { ...message, type } }); // C5: 24h window -> 422 WINDOW_CLOSED
  const consent = require('./connect-consent');
  const category = consent.resolveCategory({ ...message, type });
  await consent.assertCanSend({ orgId, conversation, userId, category });
  const meta = require('./connect-meta'); // C10: Instagram / Messenger window guard (no-op for other channels)
  const metaWindow = await meta.beforeSend({ orgId, conversation, message: { ...message, type } });
  let msg = await q(UID.message).create({
    data: {
      organization: orgId, conversation: conversation.id, channel: conversation.channel?.id ?? conversation.channel, direction: 'outbound', type,
      body: message.body ?? null, media: message.media ?? null, template: message.template ?? null, interactive: message.interactive ?? null,
      status: 'queued', sentBy: userId, sentAt: new Date(),
      ...(message.sender ? { sender: message.sender, aiMeta: message.aiMeta || null } : {}), // C14: AI replies
    },
  });
  await q(UID.conversation).update({ where: { id: conversation.id }, data: { lastMessageAt: new Date(), lastMessagePreview: previewOf(msg), unreadCount: 0, ...(conversation.firstRespondedAt ? {} : { firstRespondedAt: new Date() }) } });
  await consent.auditSend({ orgId, userId, msg, conversation, category });
  await q(UID.conversation).update({ where: { id: conversation.id }, data: { lastMessageAt: new Date(), lastMessagePreview: previewOf(msg), unreadCount: 0 } });
  realtime.publish(orgId, { type: 'message.created', conversationId: conversation.id, message: serializeMessage({ ...msg, conversation: { id: conversation.id } }) });
  require('./connect-crm-sync').afterMessage({ orgId, conversationId: conversation.id, direction: 'outbound' }); // C9 timeline (non-blocking)
  if (metaWindow) msg = await meta.afterSend({ orgId, conversation, msg, window: metaWindow }); // C10: Graph send, records sent / failed
  providers.dispatch({ orgId, conversation, messageId: msg.id }); // C5: send through the channel adapter (fire and forget; status + retries live on the message)
  return msg;
}

module.exports = {
  UID, CONV_POPULATE, matchOrCreateContact, ingestInboundMessage, queueOutboundMessage, loadConversation,
  serializeChannel, serializeConversation, serializeMessage, credentialColumns, readChannelCredentials,
};
