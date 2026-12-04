'use strict';

/**
 * Connect consent + DPDP (C20): consent records, the single send gate (canSendMessage), inbound
 * STOP/START handling, retention, per-contact export + delete, audit entries.
 * Every query carries the organization id. Audit goes to the existing CRM activity feed
 * (api::crm-activity.crm-activity), the same one the Accounts audit page reads.
 */
const rules = require('./connect-consent-rules');

const UID = {
  consent: 'api::connect-consent.consent-record',
  settings: 'api::connect-consent.messaging-setting',
  channel: 'api::connect.channel',
  conversation: 'api::connect.conversation',
  message: 'api::connect.message',
  identity: 'api::connect.contact-identity',
  contact: 'api::contact.contact',
  activity: 'api::crm-activity.crm-activity',
};
const q = (uid) => strapi.db.query(uid);
const idOf = (v) => (v == null ? null : Number(typeof v === 'object' ? v.id : v));
const STATUSES = ['opted_in', 'opted_out', 'unknown'];
const HISTORY_MAX = 100;
const DEFAULTS = { retentionDays: null, requireOptInForMarketing: true, blockNonMarketingOnOptOut: true };

/** Delete rows matching a (relation-filtered) where: look the ids up first, since a join in DELETE is not portable. */
async function deleteWhere(uid, where) {
  let n = 0;
  for (;;) {
    const rows = await q(uid).findMany({ where, select: ['id'], limit: 500 });
    if (!rows.length) return n;
    n += (await q(uid).deleteMany({ where: { id: { $in: rows.map((r) => r.id) } } }))?.count || 0;
  }
}

const fail = (status, message, code) => Object.assign(new Error(message), { status, code });

// ---- audit --------------------------------------------------------------------------------
async function logAudit({ orgId, actorId = null, subjectType, subjectId, action = 'update', summary, meta }) {
  try {
    await strapi.entityService.create(UID.activity, { data: { organization: orgId, actor: actorId, action, subjectType, subjectId, summary, meta } });
  } catch (e) {
    strapi.log.warn(`[connect-consent] audit write failed: ${e?.message || e}`);
  }
}

// ---- settings -----------------------------------------------------------------------------
async function getSettings(orgId) {
  const row = await q(UID.settings).findOne({ where: { organization: orgId } });
  return { ...DEFAULTS, ...(row ? { retentionDays: row.retentionDays ?? null, requireOptInForMarketing: row.requireOptInForMarketing !== false, blockNonMarketingOnOptOut: row.blockNonMarketingOnOptOut !== false } : {}) };
}

async function saveSettings(orgId, patch = {}, actorId = null) {
  const data = {};
  if ('retentionDays' in patch) {
    const v = patch.retentionDays;
    if (v === null || v === '' || v === undefined) data.retentionDays = null;
    else {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 3650) throw fail(400, 'retentionDays must be a whole number of days between 1 and 3650, or empty to keep forever');
      data.retentionDays = n;
    }
  }
  for (const k of ['requireOptInForMarketing', 'blockNonMarketingOnOptOut']) if (k in patch) data[k] = Boolean(patch[k]);
  const before = await getSettings(orgId);
  const row = await q(UID.settings).findOne({ where: { organization: orgId } });
  if (row) await q(UID.settings).update({ where: { id: row.id }, data });
  else await q(UID.settings).create({ data: { ...data, organization: orgId } });
  const after = await getSettings(orgId);
  await logAudit({ orgId, actorId, subjectType: 'connect_messaging_settings', subjectId: orgId, summary: 'Messaging & consent settings changed', meta: { before, after } });
  return after;
}

// ---- consent ------------------------------------------------------------------------------
const consentKey = (orgId, contactId, channelType) => `${orgId}:${contactId}:${channelType}`;

async function getConsent(orgId, contactId, channelType) {
  return q(UID.consent).findOne({ where: { consentKey: consentKey(orgId, contactId, channelType) } });
}

/** Set consent for (contact, channel type). History keeps every change. No-op when the status is unchanged. */
async function setConsent({ orgId, contactId, channelType, status, source, reason = null, actorId = null, evidence = null }) {
  if (!STATUSES.includes(status)) throw fail(400, 'Invalid consent status');
  if (!channelType) throw fail(400, 'channelType is required');
  const contact = await q(UID.contact).findOne({ where: { id: contactId, organization: orgId } });
  if (!contact) throw fail(404, 'Contact not found');
  const key = consentKey(orgId, contactId, channelType);
  const now = new Date();
  const entry = { status, source: String(source || 'manual').slice(0, 40), at: now.toISOString(), by: actorId, reason: reason ? String(reason).slice(0, 500) : null };
  const row = await q(UID.consent).findOne({ where: { consentKey: key } });
  if (row && row.status === status) return row;
  const history = [...(Array.isArray(row?.history) ? row.history : []), entry].slice(-HISTORY_MAX);
  const data = { status, source: entry.source, changedAt: now, evidence: evidence ?? { reason: entry.reason }, history };
  const saved = row
    ? await q(UID.consent).update({ where: { id: row.id }, data })
    : await q(UID.consent).create({ data: { ...data, consentKey: key, channelType, contact: contactId, organization: orgId } });
  await logAudit({
    orgId, actorId, subjectType: 'connect_consent', subjectId: contactId,
    summary: `Consent for ${channelType} set to ${status} (${entry.source})`, meta: { channelType, from: row?.status || 'unknown', to: status, source: entry.source, reason: entry.reason },
  });
  return saved;
}

/** The one send gate. Marketing needs explicit opt-in; opted-out contacts never get marketing. */
async function canSendMessage({ org, contact, channel, category }) {
  const orgId = idOf(org);
  const contactId = idOf(contact);
  let channelType = channel?.type;
  if (!channelType && idOf(channel)) channelType = (await q(UID.channel).findOne({ where: { id: idOf(channel), organization: orgId } }))?.type;
  if (!orgId || !contactId || !channelType) return { allowed: false, reason: 'unresolved_target', status: 'unknown' };
  const [policy, rec] = await Promise.all([getSettings(orgId), getConsent(orgId, contactId, channelType)]);
  const status = rec?.status || 'unknown';
  return { ...rules.evaluateSend({ policy, status, category }), status, category, channelType };
}

const BLOCK_TEXT = { opted_out: 'The contact has opted out of messaging on this channel', no_opt_in: 'Marketing messages need the contact\'s explicit opt-in', unknown_category: 'Unknown message category', unresolved_target: 'Cannot resolve the recipient' };

/** Used by every outbound creation path. Throws 403 (and audits the attempt) when blocked. */
async function assertCanSend({ orgId, conversation, userId, category }) {
  const res = await canSendMessage({ org: orgId, contact: conversation.contact, channel: conversation.channel, category });
  if (!res.allowed) {
    await logAudit({
      orgId, actorId: userId, subjectType: 'connect_message', subjectId: idOf(conversation.contact) || 0, action: 'update',
      summary: `Blocked ${category} message: ${res.reason}`, meta: { blocked: true, reason: res.reason, category, conversationId: conversation.id, channelType: res.channelType },
    });
    throw fail(403, BLOCK_TEXT[res.reason] || 'Sending is blocked by consent rules', 'CONSENT_BLOCKED');
  }
  return res;
}

function auditSend({ orgId, userId, msg, conversation, category }) {
  return logAudit({
    orgId, actorId: userId, action: 'create', subjectType: 'connect_message', subjectId: msg.id,
    summary: `Sent ${category} ${msg.type} message`, meta: { messageId: msg.id, conversationId: conversation.id, contactId: idOf(conversation.contact), category, type: msg.type, template: msg.template?.name ?? null },
  });
}

/** Inbound STOP / START handling. Sends no auto-reply (no provider is wired yet). */
async function handleInboundKeyword({ orgId, contact, channelType, message }) {
  const kw = rules.parseKeyword(message?.body);
  const contactId = idOf(contact);
  if (!kw || !contactId) return null;
  await setConsent({
    orgId, contactId, channelType, status: kw === 'stop' ? 'opted_out' : 'opted_in', source: 'keyword',
    reason: `Inbound keyword "${String(message.body).trim().slice(0, 40)}"`, evidence: { keyword: String(message.body).trim().slice(0, 40), providerMessageId: message.providerMessageId ?? null },
  });
  return kw;
}

// ---- retention ----------------------------------------------------------------------------
/** Deletes messages older than each org's retention window (null = keep forever); then empty stale conversations. */
async function runRetention({ now = new Date() } = {}) {
  const settings = await q(UID.settings).findMany({ where: { retentionDays: { $notNull: true } } });
  let messages = 0;
  let conversations = 0;
  for (const s of settings) {
    const orgId = idOf(s.organization) ?? (await q(UID.settings).findOne({ where: { id: s.id }, populate: { organization: true } }))?.organization?.id;
    if (!orgId || !(s.retentionDays > 0)) continue;
    const cutoff = new Date(new Date(now).getTime() - s.retentionDays * 86400000);
    const r = { count: await deleteWhere(UID.message, { organization: orgId, createdAt: { $lt: cutoff } }) };
    const stale = await q(UID.conversation).findMany({ where: { organization: orgId, $or: [{ lastMessageAt: { $lt: cutoff } }, { lastMessageAt: null }], createdAt: { $lt: cutoff } }, select: ['id'] });
    for (const c of stale) {
      if (!(await q(UID.message).count({ where: { organization: orgId, conversation: c.id } }))) {
        await q(UID.conversation).delete({ where: { id: c.id } });
        conversations += 1;
      }
    }
    messages += r?.count || 0;
    if (r?.count) await logAudit({ orgId, subjectType: 'connect_retention', subjectId: orgId, action: 'delete', summary: `Retention removed ${r.count} message(s) older than ${s.retentionDays} days`, meta: { retentionDays: s.retentionDays, removed: r.count } });
  }
  return { messages, conversations };
}

// ---- DPDP: export + delete ----------------------------------------------------------------
async function ownContact(orgId, contactId) {
  const c = await q(UID.contact).findOne({ where: { id: contactId, organization: orgId } });
  if (!c) throw fail(404, 'Contact not found');
  return c;
}

async function searchContacts(orgId, term) {
  const t = String(term || '').trim().slice(0, 80);
  if (t.length < 2) return [];
  const rows = await q(UID.contact).findMany({
    where: { organization: orgId, $or: [{ firstName: { $containsi: t } }, { lastName: { $containsi: t } }, { phone: { $containsi: t } }, { email: { $containsi: t } }] },
    select: ['id', 'firstName', 'lastName', 'phone', 'email'], limit: 20,
  });
  return rows;
}

async function contactConsent(orgId, contactId) {
  await ownContact(orgId, contactId);
  const rows = await q(UID.consent).findMany({ where: { organization: orgId, contact: contactId } });
  return rows.map((r) => ({ channelType: r.channelType, status: r.status, source: r.source, changedAt: r.changedAt, history: r.history || [] }));
}

async function exportContactData(orgId, contactId, actorId = null) {
  const c = await ownContact(orgId, contactId);
  const [identities, consent, convs] = await Promise.all([
    q(UID.identity).findMany({ where: { organization: orgId, contact: contactId } }),
    contactConsent(orgId, contactId),
    q(UID.conversation).findMany({ where: { organization: orgId, contact: contactId }, populate: { channel: true }, orderBy: { id: 'asc' } }),
  ]);
  const conversations = [];
  for (const cv of convs) {
    const msgs = await q(UID.message).findMany({ where: { organization: orgId, conversation: cv.id }, orderBy: { id: 'asc' } });
    conversations.push({
      id: cv.id, channelType: cv.channel?.type ?? null, status: cv.status, tags: cv.tags || [], createdAt: cv.createdAt,
      messages: msgs.map((m) => ({ id: m.id, direction: m.direction, type: m.type, body: m.body, media: m.media, template: m.template, status: m.status, sentAt: m.sentAt, createdAt: m.createdAt })),
    });
  }
  await logAudit({ orgId, actorId, subjectType: 'connect_data_export', subjectId: contactId, summary: 'Contact messaging data exported', meta: { conversations: conversations.length, messages: conversations.reduce((n, x) => n + x.messages.length, 0) } });
  return {
    exportedAt: new Date().toISOString(),
    contact: { id: c.id, firstName: c.firstName, lastName: c.lastName, phone: c.phone, email: c.email },
    identities: identities.map((i) => ({ kind: i.kind, value: i.value })),
    consent, conversations,
  };
}

/** Removes messages, conversations and identities. The Grow contact stays (CRM data) and the consent record is kept as a minimal tombstone so an opt-out is never lost. */
async function deleteContactData(orgId, contactId, actorId = null) {
  await ownContact(orgId, contactId);
  const convs = await q(UID.conversation).findMany({ where: { organization: orgId, contact: contactId }, select: ['id'] });
  let messages = 0;
  for (const cv of convs) messages += await deleteWhere(UID.message, { organization: orgId, conversation: cv.id });
  const conversations = await deleteWhere(UID.conversation, { organization: orgId, contact: contactId });
  const identities = await deleteWhere(UID.identity, { organization: orgId, contact: contactId });
  const recs = await q(UID.consent).findMany({ where: { organization: orgId, contact: contactId } });
  for (const r of recs) await q(UID.consent).update({ where: { id: r.id }, data: { evidence: { tombstone: true, deletedAt: new Date().toISOString() }, history: [] } });
  await logAudit({ orgId, actorId, action: 'delete', subjectType: 'connect_data_delete', subjectId: contactId, summary: 'Contact messaging data deleted (DPDP erasure)', meta: { messages, conversations, identities } });
  return { messages, conversations, identities };
}

module.exports = {
  ...rules, UID, DEFAULTS, getSettings, saveSettings, getConsent, setConsent, canSendMessage, assertCanSend, auditSend,
  handleInboundKeyword, runRetention, searchContacts, contactConsent, exportContactData, deleteContactData, logAudit,
};
