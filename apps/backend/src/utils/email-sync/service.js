'use strict';

/**
 * G9 email sync: connect a mailbox, pull emails that match CRM records, send from the CRM, track opens/clicks.
 * Every query is scoped by organization. Only emails to or from an address that belongs to a lead or
 * contact of the same org are stored; everything else in the mailbox is ignored.
 */
const { encryptCredentials, decryptCredentials } = require('../connect-crypto');
const { normalizeEmail } = require('../crm-dedupe');
const { getAdapter, ProviderError } = require('./providers');
const { emailConfig } = require('./config');
const { renderMerge, textToHtml } = require('./merge');
const { applyTracking, newTrackingId } = require('./tracking');

const ACCOUNT_UID = 'api::crm-email-account.crm-email-account';
const MESSAGE_UID = 'api::crm-email-message.crm-email-message';
const TEMPLATE_UID = 'api::crm-email-template.crm-email-template';
const ACTIVITY_UID = 'api::crm-activity.crm-activity';
const LEAD_UID = 'api::lead-company.lead-company';
const CONTACT_UID = 'api::contact.contact';

const MAX_RECIPIENTS = 10;
const MAX_EVENTS = 50;
const REFRESH_SKEW_MS = 60 * 1000;

class EmailError extends Error {
  constructor(message, { status = 400, code = 'EMAIL_ERROR', details } = {}) {
    super(message);
    this.name = 'EmailError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const relId = (v) => (v == null ? null : typeof v === 'object' ? v.id ?? null : v);

/** Account without secrets. */
function publicAccount(a) {
  if (!a) return null;
  return {
    id: a.id, documentId: a.documentId, provider: a.provider, email: a.email, status: a.status,
    lastSyncAt: a.lastSyncAt || null, lastError: a.lastError || null, lastErrorAt: a.lastErrorAt || null,
    messagesSynced: a.messagesSynced || 0,
  };
}

/** Message safe for the browser (no private fields; tracking id withheld). */
function publicMessage(m) {
  return {
    id: m.id, documentId: m.documentId, direction: m.direction, subject: m.subject, snippet: m.snippet,
    fromAddress: m.fromAddress, toAddresses: m.toAddresses || [], ccAddresses: m.ccAddresses || [],
    sentAt: m.sentAt, tracked: !!m.tracked, opens: m.opens || 0, clicks: m.clicks || 0,
    firstOpenedAt: m.firstOpenedAt || null, lastOpenedAt: m.lastOpenedAt || null,
    leadCompany: relId(m.leadCompany), contact: relId(m.contact), user: relId(m.user),
  };
}

// ─── Accounts ───────────────────────────────────────────────────────────────

async function listAccounts(strapi, { orgId, userId }) {
  return strapi.entityService.findMany(ACCOUNT_UID, { filters: { organization: orgId, user: userId }, sort: { createdAt: 'ASC' }, limit: 10 });
}

async function activeAccount(strapi, { orgId, userId, accountId }) {
  const filters = { organization: orgId, user: userId, status: 'active' };
  if (accountId) filters.id = accountId;
  const [a] = await strapi.entityService.findMany(ACCOUNT_UID, { filters, sort: { createdAt: 'ASC' }, limit: 1 });
  return a || null;
}

/** Stores a freshly authorised mailbox (replaces the user's existing account for the same provider). */
async function saveAccount(strapi, { orgId, userId, provider, tokens }) {
  if (!tokens.refreshToken) throw new EmailError('The provider did not return a refresh token. Remove the app from your account permissions and connect again.', { code: 'NO_REFRESH_TOKEN' });
  const data = {
    organization: orgId, user: userId, provider, email: tokens.email,
    credentialsEnc: encryptCredentials({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken }),
    tokenExpiresAt: tokens.expiresAt, status: 'active', lastError: null, lastErrorAt: null,
  };
  const [existing] = await strapi.entityService.findMany(ACCOUNT_UID, { filters: { organization: orgId, user: userId, provider }, limit: 1 });
  if (existing) return strapi.entityService.update(ACCOUNT_UID, existing.id, { data });
  return strapi.entityService.create(ACCOUNT_UID, { data });
}

async function markAccountError(strapi, account, err, { reconnect = false } = {}) {
  await strapi.entityService.update(ACCOUNT_UID, account.id, {
    data: { ...(reconnect ? { status: 'reconnect' } : {}), lastError: String(err.message || err).slice(0, 500), lastErrorAt: new Date().toISOString() },
  });
}

/** A usable access token, refreshing (and re-encrypting) when it is about to expire. */
async function freshAccessToken(strapi, account, { adapter, now = Date.now } = {}) {
  const creds = decryptCredentials(account.credentialsEnc);
  const exp = account.tokenExpiresAt ? new Date(account.tokenExpiresAt).getTime() : 0;
  if (creds.accessToken && exp - now() > REFRESH_SKEW_MS) return creds.accessToken;
  try {
    const t = await adapter.refresh({ refreshToken: creds.refreshToken });
    await strapi.entityService.update(ACCOUNT_UID, account.id, {
      data: { credentialsEnc: encryptCredentials({ accessToken: t.accessToken, refreshToken: t.refreshToken || creds.refreshToken }), tokenExpiresAt: t.expiresAt },
    });
    return t.accessToken;
  } catch (err) {
    if (err instanceof ProviderError && err.authError) {
      await markAccountError(strapi, account, new Error('The mailbox login expired or was revoked. Reconnect your account.'), { reconnect: true });
      throw new EmailError('Your mailbox needs to be reconnected.', { status: 409, code: 'EMAIL_RECONNECT' });
    }
    throw err;
  }
}

async function disconnectAccount(strapi, { orgId, userId, accountId }) {
  const [a] = await strapi.entityService.findMany(ACCOUNT_UID, { filters: { id: accountId, organization: orgId, user: userId }, limit: 1 });
  if (!a) return false;
  await strapi.entityService.delete(ACCOUNT_UID, a.id);
  return true;
}

// ─── CRM matching ───────────────────────────────────────────────────────────

/** email → { leadCompanyId, contactId } for every lead and contact of the org that has an email. */
async function loadAddressIndex(strapi, orgId) {
  const index = new Map();
  const leads = await strapi.entityService.findMany(LEAD_UID, { filters: { organization: orgId, email: { $notNull: true } }, fields: ['id', 'email'], limit: 20000 });
  for (const l of leads) {
    const e = normalizeEmail(l.email);
    if (e) index.set(e, { leadCompanyId: l.id, contactId: null });
  }
  const contacts = await strapi.entityService.findMany(CONTACT_UID, { filters: { organization: orgId, email: { $notNull: true } }, fields: ['id', 'email'], populate: { leadCompany: { fields: ['id'] } }, limit: 20000 });
  for (const c of contacts) {
    const e = normalizeEmail(c.email);
    if (!e) continue;
    const prev = index.get(e);
    index.set(e, { leadCompanyId: relId(c.leadCompany) ?? prev?.leadCompanyId ?? null, contactId: c.id });
  }
  return index;
}

function matchMessage(msg, accountEmail, index) {
  const me = String(accountEmail || '').toLowerCase();
  const outbound = String(msg.from || '').toLowerCase() === me;
  const counterparts = outbound ? [...(msg.to || []), ...(msg.cc || [])] : [msg.from];
  for (const addr of counterparts) {
    const hit = index.get(normalizeEmail(addr));
    if (hit && (hit.leadCompanyId || hit.contactId)) return { direction: outbound ? 'outbound' : 'inbound', ...hit };
  }
  return null;
}

// ─── Timeline ───────────────────────────────────────────────────────────────

/** One crm-activity row on the lead (and the contact). meta.inbound lets cadences stop when the lead replies. */
async function logEmailActivity(strapi, { orgId, actorUserId, leadCompanyId, contactId, summary, meta }) {
  const base = { organization: orgId, actor: actorUserId || null, action: 'email', summary: String(summary).slice(0, 500), meta };
  // One row per email. A contact match is stored on the contact and carries the lead, so it shows on both timelines.
  const data = contactId
    ? { ...base, subjectType: 'contact', subjectId: contactId, leadCompany: leadCompanyId || null }
    : { ...base, subjectType: 'lead_company', subjectId: leadCompanyId, leadCompany: leadCompanyId };
  if (contactId || leadCompanyId) await strapi.entityService.create(ACTIVITY_UID, { data });
}

const emailSummary = (m, who) => `${m.direction === 'outbound' ? 'Email sent' : 'Email received'}${who ? ` ${m.direction === 'outbound' ? 'to' : 'from'} ${who}` : ''}: ${m.subject || '(no subject)'}`;

// ─── Sync (inbound + emails sent outside the CRM) ───────────────────────────

/**
 * Pulls new mail for one account. Safe to run repeatedly: messages are deduped on the provider id and the RFC Message-ID.
 * @returns {{ stored: number, skipped: number }}
 */
async function syncAccount(strapi, account, { adapter = getAdapter(account.provider), now = Date.now } = {}) {
  const orgId = relId(account.organization) ?? account.organization;
  const org = typeof orgId === 'object' ? orgId.id : orgId;
  const accessToken = await freshAccessToken(strapi, account, { adapter, now });
  const index = await loadAddressIndex(strapi, org);

  let listed;
  try {
    listed = await adapter.listNew({ accessToken, accountEmail: account.email, cursor: account.syncCursor || null });
  } catch (err) {
    if (err instanceof ProviderError && err.authError) {
      await markAccountError(strapi, account, new Error('The mailbox login expired or was revoked. Reconnect your account.'), { reconnect: true });
    } else {
      await markAccountError(strapi, account, err);
    }
    throw err;
  }

  let stored = 0;
  let skipped = 0;
  const userId = relId(account.user) ?? account.user;
  for (const msg of listed.messages) {
    const hit = matchMessage(msg, account.email, index);
    if (!hit) { skipped += 1; continue; }
    const dupFilters = [{ providerMessageId: msg.providerMessageId }];
    if (msg.rfcMessageId) dupFilters.push({ rfcMessageId: msg.rfcMessageId });
    const dup = await strapi.entityService.findMany(MESSAGE_UID, { filters: { organization: org, account: account.id, $or: dupFilters }, fields: ['id'], limit: 1 });
    // A copy of the same email can arrive from two mailboxes of one org (a lead emailing two reps): each rep's account keeps its own row.
    if (dup.length) { skipped += 1; continue; }

    const row = await strapi.entityService.create(MESSAGE_UID, {
      data: {
        organization: org, account: account.id, user: userId, leadCompany: hit.leadCompanyId, contact: hit.contactId,
        direction: hit.direction, source: 'sync', providerMessageId: msg.providerMessageId, rfcMessageId: msg.rfcMessageId, threadId: msg.threadId,
        subject: String(msg.subject || '').slice(0, 500), snippet: String(msg.snippet || '').slice(0, 1000),
        fromAddress: msg.from, toAddresses: msg.to || [], ccAddresses: msg.cc || [], sentAt: msg.sentAt,
      },
    });
    await logEmailActivity(strapi, {
      orgId: org, actorUserId: hit.direction === 'outbound' ? userId : null,
      leadCompanyId: hit.leadCompanyId, contactId: hit.contactId,
      summary: emailSummary({ direction: hit.direction, subject: msg.subject }, hit.direction === 'outbound' ? (msg.to || [])[0] : msg.from),
      meta: { kind: 'email', emailMessageId: row.id, direction: hit.direction, inbound: hit.direction === 'inbound', subject: msg.subject, snippet: String(msg.snippet || '').slice(0, 200), synced: true },
    });
    stored += 1;
  }

  await strapi.entityService.update(ACCOUNT_UID, account.id, {
    data: { syncCursor: listed.cursor || account.syncCursor, lastSyncAt: new Date(now()).toISOString(), lastError: null, messagesSynced: (account.messagesSynced || 0) + stored },
  });
  return { stored, skipped };
}

/** Cron entry: every active account, one failure never stops the rest. */
async function syncAll(strapi, { limit = 500 } = {}) {
  const accounts = await strapi.entityService.findMany(ACCOUNT_UID, { filters: { status: 'active' }, populate: { organization: { fields: ['id'] }, user: { fields: ['id'] } }, limit });
  const totals = { accounts: 0, stored: 0, failed: 0 };
  for (const a of accounts) {
    totals.accounts += 1;
    try {
      const r = await syncAccount(strapi, a);
      totals.stored += r.stored;
    } catch (err) {
      totals.failed += 1;
      strapi.log.warn(`[email-sync] account ${a.id} failed: ${err.message}`);
    }
  }
  return totals;
}

// ─── Templates + merge context ──────────────────────────────────────────────

async function mergeContext(strapi, { orgId, userId, leadCompanyId, contactId }) {
  const ctx = {};
  if (leadCompanyId) {
    const [l] = await strapi.entityService.findMany(LEAD_UID, { filters: { id: leadCompanyId, organization: orgId }, limit: 1 });
    if (!l) throw new EmailError('Lead not found', { status: 404, code: 'LEAD_NOT_FOUND' });
    ctx.lead = l;
  }
  if (contactId) {
    const [c] = await strapi.entityService.findMany(CONTACT_UID, { filters: { id: contactId, organization: orgId }, populate: { leadCompany: { fields: ['id'] } }, limit: 1 });
    if (!c) throw new EmailError('Contact not found', { status: 404, code: 'CONTACT_NOT_FOUND' });
    ctx.contact = c;
    if (!ctx.lead && relId(c.leadCompany)) {
      const [l] = await strapi.entityService.findMany(LEAD_UID, { filters: { id: relId(c.leadCompany), organization: orgId }, limit: 1 });
      if (l) ctx.lead = l;
    }
  }
  const user = await strapi.db.query('plugin::users-permissions.user').findOne({ where: { id: userId }, select: ['firstName', 'lastName', 'email'] });
  ctx.user = user || {};
  const org = await strapi.db.query('api::organization.organization').findOne({ where: { id: orgId }, select: ['name'] });
  ctx.org = org || {};
  return ctx;
}

/** Renders subject + body with merge fields. */
function renderEmail({ subject, body }, ctx) {
  const s = renderMerge(subject, ctx);
  const b = renderMerge(body, ctx);
  return { subject: s.text, text: b.text, unresolved: [...new Set([...s.unresolved, ...b.unresolved])] };
}

// ─── Send ───────────────────────────────────────────────────────────────────

async function sentTodayCount(strapi, orgId, userId, now = Date.now()) {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  return strapi.db.query(MESSAGE_UID).count({ where: { organization: orgId, user: userId, direction: 'outbound', source: 'crm', createdAt: { $gte: start.toISOString() } } });
}

const cleanAddresses = (list) => [...new Set((Array.isArray(list) ? list : []).map(normalizeEmail).filter(Boolean))];

/**
 * Sends one email from the user's connected mailbox and logs it on the lead/contact timeline.
 * `subject` / `body` may contain merge fields; unresolved ones (no value, no fallback) refuse the send.
 */
async function sendEmail(strapi, { orgId, userId, accountId, to, cc, subject, body, leadCompanyId, contactId, templateId, track = true, inReplyToMessageId, adapter, now = Date.now }) {
  const toList = cleanAddresses(to);
  const ccList = cleanAddresses(cc);
  if (!toList.length) throw new EmailError('Add at least one valid recipient.', { code: 'NO_RECIPIENT' });
  if (toList.length + ccList.length > MAX_RECIPIENTS) throw new EmailError(`At most ${MAX_RECIPIENTS} recipients per email.`, { code: 'TOO_MANY_RECIPIENTS' });
  if (!leadCompanyId && !contactId) throw new EmailError('Choose the lead or contact this email belongs to.', { code: 'NO_RECORD' });

  const account = await activeAccount(strapi, { orgId, userId, accountId });
  if (!account) throw new EmailError('Connect your Gmail or Outlook account first.', { status: 409, code: 'EMAIL_NOT_CONNECTED' });

  const cfg = emailConfig();
  if (await sentTodayCount(strapi, orgId, userId, now()) >= cfg.dailyCap) {
    throw new EmailError(`Daily sending limit of ${cfg.dailyCap} emails reached.`, { status: 429, code: 'EMAIL_DAILY_CAP' });
  }

  let tpl = null;
  if (templateId) {
    const [t] = await strapi.entityService.findMany(TEMPLATE_UID, { filters: { id: templateId, organization: orgId }, limit: 1 });
    if (!t) throw new EmailError('Template not found', { status: 404, code: 'TEMPLATE_NOT_FOUND' });
    tpl = t;
  }
  const ctx = await mergeContext(strapi, { orgId, userId, leadCompanyId, contactId });
  const rendered = renderEmail({ subject: subject ?? tpl?.subject ?? '', body: body ?? tpl?.body ?? '' }, ctx);
  if (rendered.unresolved.length) {
    throw new EmailError(`These merge fields have no value: ${rendered.unresolved.join(', ')}. Fill them in or add a fallback like {{contact.firstName|there}}.`, { code: 'MERGE_UNRESOLVED', details: { unresolved: rendered.unresolved } });
  }
  if (!rendered.subject.trim()) throw new EmailError('Add a subject.', { code: 'NO_SUBJECT' });
  if (!rendered.text.trim()) throw new EmailError('The email is empty.', { code: 'NO_BODY' });

  let inReplyTo; let threadId;
  if (inReplyToMessageId) {
    const [parent] = await strapi.entityService.findMany(MESSAGE_UID, { filters: { id: inReplyToMessageId, organization: orgId }, limit: 1 });
    if (parent) { inReplyTo = parent.rfcMessageId || undefined; threadId = parent.threadId || undefined; }
  }

  const trackingId = track ? newTrackingId() : null;
  let html = textToHtml(rendered.text);
  if (track) html = applyTracking(html, trackingId, cfg);

  const impl = adapter || getAdapter(account.provider);
  const accessToken = await freshAccessToken(strapi, account, { adapter: impl, now });
  const fromName = [ctx.user.firstName, ctx.user.lastName].filter(Boolean).join(' ');
  let sent;
  try {
    sent = await impl.send({ accessToken, accountEmail: account.email, fromName, to: toList, cc: ccList, subject: rendered.subject, text: rendered.text, html, inReplyTo, threadId });
  } catch (err) {
    if (err instanceof ProviderError && err.authError) {
      await markAccountError(strapi, account, new Error('The mailbox login expired or was revoked. Reconnect your account.'), { reconnect: true });
      throw new EmailError('Your mailbox needs to be reconnected.', { status: 409, code: 'EMAIL_RECONNECT' });
    }
    throw new EmailError(`The mail provider refused the email: ${err.message}`, { status: 502, code: 'EMAIL_PROVIDER_ERROR' });
  }

  const row = await strapi.entityService.create(MESSAGE_UID, {
    data: {
      organization: orgId, account: account.id, user: userId, leadCompany: leadCompanyId || relId(ctx.contact?.leadCompany) || null, contact: contactId || null,
      direction: 'outbound', source: 'crm', providerMessageId: sent.providerMessageId, rfcMessageId: sent.rfcMessageId, threadId: sent.threadId,
      subject: rendered.subject.slice(0, 500), snippet: rendered.text.slice(0, 300),
      fromAddress: account.email, toAddresses: toList, ccAddresses: ccList, sentAt: new Date(now()).toISOString(),
      trackingId, tracked: !!track, events: [],
    },
  });
  if (tpl) await strapi.entityService.update(TEMPLATE_UID, tpl.id, { data: { uses: (tpl.uses || 0) + 1 } });
  await logEmailActivity(strapi, {
    orgId, actorUserId: userId, leadCompanyId: row.leadCompany ? relId(row.leadCompany) : leadCompanyId || null, contactId: contactId || null,
    summary: emailSummary({ direction: 'outbound', subject: rendered.subject }, toList[0]),
    meta: { kind: 'email', emailMessageId: row.id, direction: 'outbound', inbound: false, subject: rendered.subject, snippet: rendered.text.slice(0, 200), tracked: !!track },
  });
  return publicMessage(row);
}

// ─── Tracking events ────────────────────────────────────────────────────────

async function recordTrackingEvent(strapi, trackingId, type, { url, now = Date.now } = {}) {
  const [m] = await strapi.entityService.findMany(MESSAGE_UID, { filters: { trackingId }, populate: { organization: { fields: ['id'] }, leadCompany: { fields: ['id'] }, contact: { fields: ['id'] } }, limit: 1 });
  if (!m || !m.tracked) return null;
  const at = new Date(now()).toISOString();
  const events = [...(Array.isArray(m.events) ? m.events : []), { type, at, ...(url ? { url: String(url).slice(0, 300) } : {}) }].slice(-MAX_EVENTS);
  const data = { events };
  if (type === 'open') {
    data.opens = (m.opens || 0) + 1;
    data.lastOpenedAt = at;
    if (!m.firstOpenedAt) data.firstOpenedAt = at;
  } else {
    data.clicks = (m.clicks || 0) + 1;
  }
  await strapi.entityService.update(MESSAGE_UID, m.id, { data });

  // The timeline gets one line the first time the lead opens and the first time they click, not one per hit.
  const first = type === 'open' ? !m.firstOpenedAt : !(m.clicks > 0);
  if (first) {
    await logEmailActivity(strapi, {
      orgId: relId(m.organization), actorUserId: null, leadCompanyId: relId(m.leadCompany), contactId: relId(m.contact),
      summary: `${type === 'open' ? 'Opened' : 'Clicked a link in'} email: ${m.subject || '(no subject)'}`,
      meta: { kind: `email_${type}`, emailMessageId: m.id, inbound: false },
    });
  }
  return { id: m.id, type };
}

module.exports = {
  ACCOUNT_UID, MESSAGE_UID, TEMPLATE_UID, EmailError, publicAccount, publicMessage,
  listAccounts, activeAccount, saveAccount, disconnectAccount, freshAccessToken,
  loadAddressIndex, matchMessage, syncAccount, syncAll,
  mergeContext, renderEmail, sendEmail, recordTrackingEvent,
};
