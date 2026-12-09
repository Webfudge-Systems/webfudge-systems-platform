'use strict';

/**
 * Connect (C12): e-mail channels in the shared inbox. Registered for channels with type=email and provider
 *  - google | microsoft: a shared mailbox connected by OAuth. Reuses G9's provider adapters (email-sync/providers.js),
 *    G9's signed OAuth state and OAuth app config (GOOGLE_* / MS_*), and connect-crypto for the stored tokens.
 *    Inbound = polling (cron + "sync now"), outbound = the same adapter's send().
 *  - forwarding: a support@ address that forwards (or an inbound-parse service that POSTs) to a per-channel webhook URL.
 *    Outbound goes through ./transport (mock by default).
 * Inbound mail goes through connect-inbox ingestInboundMessage (contact match, SLA, AI, workflows all keep firing) and is
 * threaded by Message-ID / In-Reply-To / References, with the normalized subject as a fallback.
 * Every query carries the organization id. Tokens and secrets live only in channel.credentialsEncrypted.
 */
const crypto = require('node:crypto');
const providers = require('../connect-providers');
const { encryptCredentials, decryptCredentials } = require('../connect-crypto');
const { emailConfig, missingConfig, signState, verifyState, safeEqual } = require('../email-sync/config');
const { getAdapter, ProviderError } = require('../email-sync/providers');
const { textToHtml } = require('../email-sync/merge');
const { isAdminRole } = require('../rbac');
const P = require('./parse');
const { getTransport } = require('./transport');

const UID = { channel: 'api::connect.channel', conversation: 'api::connect.conversation', message: 'api::connect.message' };
const q = (uid) => strapi.db.query(uid);
const MAILBOX = ['google', 'microsoft'];
const PROVIDERS = [...MAILBOX, 'forwarding'];
const MAX_ATTEMPTS = 5;
const BACKOFF_MS = [60e3, 5 * 60e3, 15 * 60e3, 60 * 60e3, 3 * 3600e3];
const STALE_QUEUED_MS = 2 * 60e3;
const REFRESH_SKEW_MS = 60e3;
const SUBJECT_THREAD_DAYS = 7;
const fail = (status, message, code) => Object.assign(new Error(message), { status, code });
const handles = (ch) => ch?.type === 'email' && PROVIDERS.includes(ch?.provider);
const idOf = (v) => (v && typeof v === 'object' ? v.id : v);

const tails = new Map();
async function withLock(key, fn) {
  const prev = tails.get(key) || Promise.resolve();
  let release;
  const next = new Promise((r) => (release = r));
  const tail = prev.then(() => next);
  tails.set(key, tail);
  await prev;
  try { return await fn(); } finally { release(); if (tails.get(key) === tail) tails.delete(key); }
}

// ---- status / setup ---------------------------------------------------------------------------------
function status() {
  const t = getTransport();
  const cfg = emailConfig();
  return {
    providers: Object.fromEntries(MAILBOX.map((p) => { const missing = missingConfig(p, cfg); return [p, { configured: !missing.length, missing }]; })),
    outbound: { mode: t.mode, configured: t.mode !== 'mock' }, // forwarding-address channels reply through this
    inboundBase: cfg.publicUrl ? `${cfg.publicUrl}/api/connect-email/inbound` : null,
  };
}

const connectAppUrl = () => String(process.env.CONNECT_APP_URL || 'http://localhost:3009').replace(/\/+$/, '');

function oauthStart({ orgId, userId, provider }) {
  if (!MAILBOX.includes(provider)) throw fail(400, 'provider must be google or microsoft');
  const missing = missingConfig(provider);
  if (missing.length) throw Object.assign(fail(503, 'Mailbox connection is not set up for this provider on this server yet.', 'EMAIL_NOT_CONFIGURED'), { missing });
  const state = signState({ o: orgId, u: userId, p: provider, purpose: 'connect-email' });
  return { url: getAdapter(provider).authUrl({ state }) };
}

async function upsertMailboxChannel({ orgId, provider, tokens, name }) {
  const address = String(tokens.email || '').toLowerCase();
  if (!address) throw fail(400, 'The provider did not return a mailbox address');
  const taken = await q(UID.channel).findOne({ where: { type: 'email', externalId: address, organization: { $ne: orgId } } });
  if (taken) throw fail(400, 'This mailbox is already connected to another organization', 'MAILBOX_TAKEN');
  const creds = { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, expiresAt: tokens.expiresAt, email: address };
  const cols = { credentialsEncrypted: encryptCredentials(creds), credentialsMeta: { fields: { email: address, accessToken: '••••', refreshToken: '••••' } } };
  const existing = await q(UID.channel).findOne({ where: { organization: orgId, type: 'email', externalId: address } });
  const config = { ...(existing?.config || {}), lastError: null };
  if (existing) return q(UID.channel).update({ where: { id: existing.id }, data: { ...cols, provider, status: 'active', config } });
  return q(UID.channel).create({ data: { name: name || `Email · ${address}`, type: 'email', provider, externalId: address, status: 'active', organization: orgId, config, ...cols } });
}

/** Handles the Google / Microsoft redirect for a Connect mailbox. Returns the Connect-app URL to send the browser to. */
async function completeOAuth({ provider, state, query }) {
  const back = (result) => `${connectAppUrl()}/settings/email-sms?email=${result}`;
  const q0 = query || {};
  if (q0.error) return back(q0.error === 'access_denied' ? 'denied' : 'cancelled');
  if (!state || state.p !== provider || state.purpose !== 'connect-email') return back('expired');
  if (missingConfig(provider).length) return back('not_configured');
  const m = await q('api::organization-user.organization-user').findOne({ where: { organization: state.o, user: state.u }, populate: { role: true } });
  const org = await q('api::organization.organization').findOne({ where: { id: state.o }, populate: { owner: { select: ['id'] } } });
  if (!m || !(isAdminRole(m.role) || org?.owner?.id === state.u)) return back('not_member'); // Admin or the organization owner, like channel setup
  try {
    const tokens = await getAdapter(provider).exchangeCode({ code: String(q0.code || '') });
    if (!tokens.refreshToken) return back('no_refresh');
    await upsertMailboxChannel({ orgId: state.o, provider, tokens });
  } catch (e) {
    strapi.log.warn(`[connect-email] oauth exchange failed (${provider}): ${e?.message || e}`);
    return back(e.code === 'MAILBOX_TAKEN' ? 'conflict' : 'exchange_failed');
  }
  return back('connected');
}

const newSecret = () => crypto.randomBytes(24).toString('base64url');
const inboundUrl = (channelId, secret) => {
  const base = emailConfig().publicUrl;
  return `${base ? `${base}/api/connect-email/inbound` : '/api/connect-email/inbound'}/${channelId}/${secret}`;
};

async function connectForwarding({ orgId, address, name, fromName }) {
  const addr = P.addressesOf(address)[0];
  if (!addr) throw fail(400, 'A valid support address (for example support@yourcompany.com) is required');
  if (await q(UID.channel).findOne({ where: { type: 'email', externalId: addr, organization: orgId } })) throw fail(400, 'This address is already connected');
  if (await q(UID.channel).findOne({ where: { type: 'email', externalId: addr } })) throw fail(400, 'This address is already connected to another organization');
  const secret = newSecret();
  const creds = { inboundSecret: secret, fromName: fromName ? String(fromName).slice(0, 80) : null };
  const row = await q(UID.channel).create({
    data: {
      name: String(name || `Email · ${addr}`).slice(0, 120), type: 'email', provider: 'forwarding', externalId: addr, status: 'active', organization: orgId,
      credentialsEncrypted: encryptCredentials(creds), credentialsMeta: { fields: { inboundSecret: '••••' } }, config: {},
    },
  });
  return { channel: row, inboundUrl: inboundUrl(row.id, secret) }; // the secret is shown once
}

async function rotateSecret({ orgId, channelId }) {
  const ch = await q(UID.channel).findOne({ where: { id: channelId, organization: orgId, type: 'email', provider: 'forwarding' } });
  if (!ch) throw fail(404, 'Forwarding channel not found');
  const creds = { ...decryptCredentials(ch.credentialsEncrypted), inboundSecret: newSecret() };
  await q(UID.channel).update({ where: { id: ch.id }, data: { credentialsEncrypted: encryptCredentials(creds) } });
  return { inboundUrl: inboundUrl(ch.id, creds.inboundSecret) };
}

// ---- inbound: threading + ingestion ----------------------------------------------------------------
async function findThread({ orgId, channel, from, ids, subject }) {
  if (ids.length) {
    const hits = await q(UID.message).findMany({ where: { organization: orgId, channel: channel.id, providerMessageId: { $in: ids } }, populate: { conversation: true }, limit: 20 });
    for (const id of ids) {
      const h = hits.find((m) => m.providerMessageId === id && m.conversation?.id);
      if (h) return h.conversation.id;
    }
  }
  const key = P.subjectKey(subject);
  if (!key) return null;
  const since = Date.now() - SUBJECT_THREAD_DAYS * 86400e3;
  const cands = await q(UID.conversation).findMany({ where: { organization: orgId, channel: channel.id, externalContactId: from, status: { $in: ['open', 'pending'] } }, orderBy: { id: 'desc' }, limit: 20 });
  return cands.find((c) => c.metadata?.email?.subjectKey === key && (!c.lastMessageAt || +new Date(c.lastMessageAt) >= since))?.id || null;
}

/**
 * One inbound e-mail (already authenticated by whoever delivered it). Idempotent by Message-ID.
 * @param {{org: object, channel: object, email: ReturnType<typeof P.mapInbound>, self?: string[]}} args
 */
async function ingestEmail({ org, channel, email, self = [] }) {
  const from = email.from;
  if (!from) return { ignored: 'no_sender' };
  if ([channel.externalId, ...self].filter(Boolean).some((a) => String(a).toLowerCase() === from)) return { ignored: 'self' };
  if (email.auto) return { ignored: 'auto' }; // auto-replies, bulk and list mail never open conversations
  const orgId = idOf(org);
  const messageId = email.messageId || `gen-${crypto.createHash('sha1').update(`${from}|${email.subject}|${+email.sentAt}|${email.bodyText}`).digest('hex').slice(0, 24)}@connect.local`;
  const ids = P.referenceIds(email.inReplyTo, email.references);
  const conversationId = await findThread({ orgId, channel, from, ids, subject: email.subject });
  const body = P.stripQuoted(email.bodyText) || '(no text)';
  const subject = email.subject || '(no subject)';
  const r = await require('../connect-inbox').ingestInboundMessage({
    org, channel, externalContactId: from,
    message: {
      type: 'text', body, providerMessageId: messageId, sentAt: email.sentAt, profileName: email.fromName, phone: null,
      conversationId: conversationId || undefined, newConversation: !conversationId,
      conversationMetadata: { email: { subject: P.cleanSubject(subject), subjectKey: P.subjectKey(subject) } },
      emailMeta: { subject: P.cleanSubject(subject), messageId, inReplyTo: email.inReplyTo || null, references: ids.slice(0, 30), from, to: email.to || [], cc: email.cc || [] },
    },
  });
  const conv = r.conversation;
  if (email.threadId && conv && !conv.metadata?.email?.providerThreadId) { // Gmail / Graph thread id: lets the reply join the same thread in the mailbox
    await q(UID.conversation).update({ where: { id: conv.id }, data: { metadata: { ...(conv.metadata || {}), email: { ...(conv.metadata?.email || {}), providerThreadId: String(email.threadId) } } } });
  }
  return { duplicate: Boolean(r.duplicate), conversationId: conv?.id ?? null, threaded: Boolean(conversationId) };
}

/** POST /connect-email/inbound/:channelId/:secret. Wrong id / secret / channel kind all answer 404. */
async function handleInbound({ channelId, secret, payload }) {
  const notFound = { status: 404, body: { error: { status: 404, name: 'NotFoundError', message: 'Not found' } } };
  const id = Number(channelId);
  const channel = Number.isInteger(id) ? await q(UID.channel).findOne({ where: { id }, populate: { organization: true } }) : null;
  if (!channel || channel.type !== 'email' || channel.provider !== 'forwarding' || channel.status === 'disabled' || !channel.organization?.id) return notFound;
  let creds;
  try { creds = decryptCredentials(channel.credentialsEncrypted); } catch { return notFound; }
  if (!creds.inboundSecret || !safeEqual(secret, creds.inboundSecret)) return notFound;
  const email = P.mapInbound(payload && typeof payload === 'object' ? payload : {});
  if (!email.from) return { status: 400, body: { error: { status: 400, name: 'BadRequestError', message: 'from is required' } } };
  const r = await ingestEmail({ org: channel.organization, channel, email });
  return { status: 200, body: { ok: true, ...r } };
}

// ---- mailbox sync ------------------------------------------------------------------------------------
async function freshAccessToken(channel, creds, adapter, now) {
  const exp = creds.expiresAt ? +new Date(creds.expiresAt) : 0;
  if (creds.accessToken && exp - now() > REFRESH_SKEW_MS) return creds.accessToken;
  const t = await adapter.refresh({ refreshToken: creds.refreshToken });
  const next = { ...creds, accessToken: t.accessToken, refreshToken: t.refreshToken || creds.refreshToken, expiresAt: t.expiresAt };
  await q(UID.channel).update({ where: { id: channel.id }, data: { credentialsEncrypted: encryptCredentials(next) } });
  return t.accessToken;
}

async function markChannelError(channel, message, { reconnect = false } = {}) {
  await q(UID.channel).update({ where: { id: channel.id }, data: { ...(reconnect ? { status: 'error' } : {}), config: { ...(channel.config || {}), lastError: String(message).slice(0, 300), lastErrorAt: new Date().toISOString() } } });
}

/** Pulls new mail for one mailbox channel into the inbox. Safe to repeat (deduped by Message-ID). */
async function syncChannel(channel, { adapter, now = Date.now } = {}) {
  if (channel.type !== 'email' || !MAILBOX.includes(channel.provider)) throw fail(400, 'Not a mailbox channel');
  const org = channel.organization && typeof channel.organization === 'object' ? channel.organization : { id: channel.organization };
  const impl = adapter || getAdapter(channel.provider);
  let creds;
  try { creds = decryptCredentials(channel.credentialsEncrypted); } catch { await markChannelError(channel, 'Channel credentials cannot be read', { reconnect: true }); throw fail(409, 'Reconnect this mailbox'); }
  let listed;
  try {
    const accessToken = await freshAccessToken(channel, creds, impl, now);
    listed = await impl.listNew({ accessToken, accountEmail: creds.email, cursor: channel.config?.syncCursor || null, withBody: true });
  } catch (e) {
    const auth = e instanceof ProviderError && e.authError;
    await markChannelError(channel, auth ? 'The mailbox login expired or was revoked. Reconnect it.' : e.message, { reconnect: auth });
    throw auth ? fail(409, 'This mailbox needs to be reconnected', 'EMAIL_RECONNECT') : e;
  }
  const out = { stored: 0, duplicates: 0, ignored: 0, errors: 0 };
  for (const m of listed.messages || []) {
    try {
      const r = await ingestEmail({
        org, channel, self: [creds.email],
        email: {
          from: m.from, fromName: null, to: m.to || [], cc: m.cc || [], subject: m.subject || '', messageId: P.normalizeMessageId(m.rfcMessageId) || `${channel.provider}-${m.providerMessageId}`,
          inReplyTo: P.normalizeMessageId(m.inReplyTo), references: m.references || null, bodyText: m.bodyText || m.snippet || '', sentAt: new Date(m.sentAt), auto: Boolean(m.auto), threadId: m.threadId || null,
        },
      });
      if (r.ignored) out.ignored += 1; else if (r.duplicate) out.duplicates += 1; else out.stored += 1;
    } catch (e) {
      out.errors += 1;
      strapi.log.warn(`[connect-email] message ${m.providerMessageId} skipped: ${e?.message || e}`);
    }
  }
  const fresh = await q(UID.channel).findOne({ where: { id: channel.id } }); // config may have changed during ingestion
  await q(UID.channel).update({
    where: { id: channel.id },
    data: { config: { ...(fresh?.config || {}), ...(out.errors ? {} : { syncCursor: listed.cursor || channel.config?.syncCursor || null }), lastSyncAt: new Date(now()).toISOString(), lastError: null, stored: (fresh?.config?.stored || 0) + out.stored } },
  });
  return out;
}

/** Cron: every active mailbox channel; one failure never stops the rest. */
async function syncAll({ limit = 200 } = {}) {
  const rows = await q(UID.channel).findMany({ where: { type: 'email', provider: { $in: MAILBOX }, status: 'active' }, populate: { organization: true }, limit });
  const t = { channels: 0, stored: 0, failed: 0 };
  for (const ch of rows) {
    if (!ch.organization?.id) continue;
    t.channels += 1;
    try { t.stored += (await syncChannel(ch)).stored; } catch (e) { t.failed += 1; strapi.log.warn(`[connect-email] channel ${ch.id} sync failed: ${e?.message || e}`); }
  }
  return t;
}

// ---- outbound ------------------------------------------------------------------------------------------
const recipientOf = (conv) => P.addressesOf(conv?.externalContactId)[0] || P.addressesOf(conv?.contact?.email)[0] || null;

async function beforeQueue({ conversation, message }) {
  if (!recipientOf(conversation)) throw fail(422, 'This conversation has no e-mail address to reply to.', 'NO_RECIPIENT');
  if (message.type === 'template' || message.type === 'interactive') throw fail(422, 'E-mail replies are plain text.', 'UNSUPPORTED_TYPE');
}

const publish = (orgId, msg) => require('../connect-realtime').publish(orgId, { type: 'message.updated', conversationId: msg.conversation?.id ?? msg.conversation, message: require('../connect-inbox').serializeMessage(msg) });
async function markFailed(orgId, msg, errorMessage) {
  const data = { status: 'failed', errorMessage: String(errorMessage).slice(0, 300), nextRetryAt: null };
  await q(UID.message).update({ where: { id: msg.id }, data });
  publish(orgId, { ...msg, ...data });
}

/** Sends one queued reply. Safe to call twice: a message that already has a providerMessageId is never sent again. */
async function dispatch({ orgId, messageId, adapter, now = Date.now }) {
  return withLock(`mail:send:${messageId}`, async () => {
    const msg = await q(UID.message).findOne({ where: { id: messageId, organization: orgId }, populate: { conversation: { populate: { contact: true, channel: true } } } });
    if (!msg || msg.direction !== 'outbound' || msg.status !== 'queued' || msg.providerMessageId) return { skipped: true };
    const conv = msg.conversation;
    const ch = conv?.channel;
    if (!handles(ch) || ch.status === 'disabled') return { skipped: true };
    const to = recipientOf(conv);
    if (!to) { await markFailed(orgId, msg, 'No e-mail address to reply to'); return { failed: true, code: 'NO_RECIPIENT' }; }
    let creds;
    try { creds = decryptCredentials(ch.credentialsEncrypted); } catch { await markFailed(orgId, msg, 'Channel credentials cannot be read'); return { failed: true, code: 'BAD_CREDENTIALS' }; }

    // thread headers from the messages already in this conversation (oldest first, capped)
    const prior = await q(UID.message).findMany({ where: { organization: orgId, conversation: conv.id, id: { $ne: msg.id }, providerMessageId: { $notNull: true } }, orderBy: { id: 'desc' }, limit: 12 });
    const chain = prior.map((m) => m.providerMessageId).reverse();
    const inReplyTo = chain[chain.length - 1] || null;
    const references = chain.length ? chain.map((i) => `<${i}>`).join(' ') : null;
    const subject = P.replySubject(conv.metadata?.email?.subject);
    const text = String(msg.body || '');
    const html = textToHtml(text);
    const mailbox = MAILBOX.includes(ch.provider);
    const fromAddress = mailbox ? creds.email : ch.externalId;
    const sender = msg.sentBy ? await q('plugin::users-permissions.user').findOne({ where: { id: idOf(msg.sentBy) }, select: ['firstName', 'lastName'] }).catch(() => null) : null;
    const fromName = creds.fromName || [sender?.firstName, sender?.lastName].filter(Boolean).join(' ') || ch.name;

    let sent;
    let rfcId;
    try {
      if (mailbox) {
        const impl = adapter || getAdapter(ch.provider);
        const accessToken = await freshAccessToken(ch, creds, impl, now);
        const r = await impl.send({ accessToken, accountEmail: creds.email, fromName, to: [to], subject, text, html, inReplyTo: inReplyTo ? `<${inReplyTo}>` : undefined, references: references || undefined, threadId: conv.metadata?.email?.providerThreadId || undefined });
        rfcId = P.normalizeMessageId(r.rfcMessageId) || r.providerMessageId;
        sent = r;
      } else {
        const t = getTransport();
        if (t.mode === 'mock' && process.env.NODE_ENV === 'production') { await markFailed(orgId, msg, 'Outbound e-mail is not configured on this server'); return { failed: true, code: 'NOT_CONFIGURED' }; }
        rfcId = `${crypto.randomUUID()}@${String(fromAddress).split('@')[1] || 'connect.local'}`;
        sent = await t.send({ from: fromAddress, fromName, to: [to], subject, text, html, messageId: rfcId, inReplyTo, references });
      }
    } catch (e) {
      if (e instanceof ProviderError && e.authError) { await markChannelError(ch, 'The mailbox login expired or was revoked. Reconnect it.', { reconnect: true }); await markFailed(orgId, msg, 'The mailbox needs to be reconnected'); return { failed: true, code: 'EMAIL_RECONNECT' }; }
      const attempts = (msg.attempts || 0) + 1;
      const transient = e.transient === true || (e instanceof ProviderError && (e.status >= 500 || e.status === 429));
      if (transient && attempts < MAX_ATTEMPTS) {
        await q(UID.message).update({ where: { id: msg.id }, data: { attempts, nextRetryAt: new Date(now() + BACKOFF_MS[attempts - 1]), errorMessage: null } });
        return { retry: true, attempts };
      }
      await q(UID.message).update({ where: { id: msg.id }, data: { attempts } });
      await markFailed(orgId, msg, e.message || 'Send failed');
      return { failed: true };
    }
    const data = {
      status: 'sent', providerMessageId: rfcId, dedupeKey: `${ch.id}:${rfcId}`, attempts: (msg.attempts || 0) + 1, nextRetryAt: null, errorMessage: null,
      email: { subject, messageId: rfcId, inReplyTo, references: chain.slice(-30), from: fromAddress, to: [to], providerId: sent.providerMessageId || null },
    };
    await q(UID.message).update({ where: { id: msg.id }, data });
    publish(orgId, { ...msg, ...data });
    if (sent.threadId && !conv.metadata?.email?.providerThreadId) {
      await q(UID.conversation).update({ where: { id: conv.id }, data: { metadata: { ...(conv.metadata || {}), email: { ...(conv.metadata?.email || {}), providerThreadId: sent.threadId } } } });
    }
    return { sent: true, providerMessageId: rfcId };
  });
}

/** Cron: retry transient failures whose backoff elapsed, and pick up queued mail nobody dispatched. */
async function retryDue({ now = new Date() } = {}) {
  const stale = new Date(+now - STALE_QUEUED_MS);
  const rows = await q(UID.message).findMany({
    where: { direction: 'outbound', status: 'queued', providerMessageId: { $null: true }, $or: [{ nextRetryAt: { $lte: now } }, { nextRetryAt: { $null: true }, createdAt: { $lt: stale } }] },
    populate: { organization: true, conversation: { populate: { channel: true } } }, limit: 100,
  });
  let n = 0;
  for (const m of rows) {
    if (!handles(m.conversation?.channel) || !m.organization?.id) continue;
    await dispatch({ orgId: m.organization.id, messageId: m.id });
    n += 1;
  }
  return n;
}

providers.register('email', 'google', { beforeQueue, dispatch });
providers.register('email', 'microsoft', { beforeQueue, dispatch });
providers.register('email', 'forwarding', { beforeQueue, dispatch });

module.exports = {
  PROVIDERS, MAILBOX, handles, status, oauthStart, completeOAuth, connectForwarding, rotateSecret, ingestEmail, handleInbound,
  syncChannel, syncAll, beforeQueue, dispatch, retryDue, inboundUrl, verifyState,
};
