'use strict';

/**
 * Connect (C5): WhatsApp over Gupshup. Registered for channels with type=whatsapp, provider=gupshup.
 *  - beforeQueue: 24h customer-service window (free-form only inside it, else a template is required)
 *  - dispatch:    sends a queued outbound message through the transport, records sent/failed, schedules retries
 *  - retryDue:    cron entry point for transient failures (DB-backed queue: message.attempts / nextRetryAt)
 *  - handleWebhook: verified inbound messages (through connect-inbox ingestion) and delivery/read/failed statuses
 * Every query carries the organization id once the channel is known.
 */
const gupshup = require('./gupshup');
const providers = require('../connect-providers');
const { decryptCredentials } = require('../connect-crypto');
const { normalizePhone } = require('../connect-phone');

const UID = { channel: 'api::connect.channel', conversation: 'api::connect.conversation', message: 'api::connect.message' };
const q = (uid) => strapi.db.query(uid);
const WINDOW_MS = 24 * 3600 * 1000;
const MAX_ATTEMPTS = 5;
const BACKOFF_MS = [60e3, 5 * 60e3, 15 * 60e3, 60 * 60e3, 3 * 3600e3];
const STALE_QUEUED_MS = 2 * 60e3; // queued and never dispatched (crash / lost fire-and-forget)
const RANK = { queued: 0, sent: 1, delivered: 2, read: 3 };
const fail = (status, message, code, extra = {}) => Object.assign(new Error(message), { status, code, ...extra });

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

// ---- 24h window ----------------------------------------------------------------------------
function windowFrom(lastInboundAt, now = new Date()) {
  const at = lastInboundAt ? new Date(lastInboundAt) : null;
  const expiresAt = at && !Number.isNaN(+at) ? new Date(+at + WINDOW_MS) : null;
  return { required: true, open: Boolean(expiresAt && expiresAt > now), expiresAt: expiresAt ? expiresAt.toISOString() : null };
}

async function lastInboundAt(orgId, conversation) {
  if (conversation.lastInboundAt !== undefined && conversation.lastInboundAt !== null) return conversation.lastInboundAt;
  const m = await q(UID.message).findOne({ where: { organization: orgId, conversation: conversation.id, direction: 'inbound' }, orderBy: { sentAt: 'desc' } });
  return m?.sentAt || null;
}

const serviceWindow = (conversation) => windowFrom(conversation?.lastInboundAt);

async function beforeQueue({ orgId, conversation, message }) {
  if (message.type === 'template') return;
  const w = windowFrom(await lastInboundAt(orgId, conversation));
  if (!w.open) throw fail(422, 'The 24-hour customer service window is closed. Send an approved template message instead.', 'WINDOW_CLOSED', { templateRequired: true, expiresAt: w.expiresAt });
}

// ---- realtime + status plumbing ------------------------------------------------------------------
function publishUpdate(orgId, msg) {
  const I = require('../connect-inbox');
  require('../connect-realtime').publish(orgId, { type: 'message.updated', conversationId: msg.conversation?.id ?? msg.conversation, message: I.serializeMessage(msg) });
}

const pending = new Map(); // status callbacks that beat the send response: providerMessageId -> [event]
function stash(ev) {
  const now = Date.now();
  for (const [k, v] of pending) if (now - v.at > 120e3) pending.delete(k);
  const e = pending.get(ev.providerMessageId) || { at: now, events: [] };
  e.events.push(ev);
  pending.set(ev.providerMessageId, e);
}

async function applyStatus(orgId, channelId, ev) {
  const ids = [ev.providerMessageId, ...(ev.altIds || [])];
  const msg = await q(UID.message).findOne({ where: { organization: orgId, channel: channelId, direction: 'outbound', providerMessageId: { $in: ids } }, populate: { conversation: true } });
  if (!msg) return null;
  const cur = msg.status;
  const ok = ev.status === 'failed' ? cur === 'queued' || cur === 'sent' : cur !== 'failed' && RANK[ev.status] > (RANK[cur] ?? -1);
  if (!ok) return { id: msg.id, applied: false };
  const data = { status: ev.status, ...(ev.status === 'failed' ? { errorMessage: ev.errorMessage || 'Delivery failed' } : {}) };
  await q(UID.message).update({ where: { id: msg.id }, data });
  publishUpdate(orgId, { ...msg, ...data });
  return { id: msg.id, applied: true };
}

// ---- outbound ------------------------------------------------------------------------------------
async function loadForSend(orgId, messageId) {
  return q(UID.message).findOne({ where: { id: messageId, organization: orgId }, populate: { conversation: { populate: { contact: true, channel: true } }, channel: true } });
}

async function markFailed(orgId, msg, errorMessage) {
  const data = { status: 'failed', errorMessage: String(errorMessage).slice(0, 300), nextRetryAt: null };
  await q(UID.message).update({ where: { id: msg.id }, data });
  publishUpdate(orgId, { ...msg, ...data });
}

/** Sends one queued message. Safe to call twice: a message that already has a providerMessageId is never sent again. */
async function dispatch({ orgId, messageId }) {
  return withLock(`wa:send:${messageId}`, async () => {
    const msg = await loadForSend(orgId, messageId);
    if (!msg || msg.direction !== 'outbound' || msg.status !== 'queued' || msg.providerMessageId) return { skipped: true };
    const conv = msg.conversation;
    const ch = conv?.channel;
    if (!ch || ch.type !== 'whatsapp' || ch.provider !== 'gupshup' || String(ch.status) === 'disabled') return { skipped: true };

    if (msg.type !== 'template') {
      const w = windowFrom(await lastInboundAt(orgId, conv));
      if (!w.open) { await markFailed(orgId, msg, 'The 24-hour customer service window closed before this message was sent. Send a template instead.'); return { failed: true, code: 'WINDOW_CLOSED' }; }
    }
    let creds;
    try {
      creds = ch.credentialsEncrypted ? decryptCredentials(ch.credentialsEncrypted) : {};
    } catch {
      await markFailed(orgId, msg, 'Channel credentials cannot be read');
      return { failed: true, code: 'BAD_CREDENTIALS' };
    }
    const to = normalizePhone(conv.externalContactId || conv.contact?.phone, 'IN');
    let result;
    try {
      const req = gupshup.buildSendRequest({ creds, destination: to, message: msg });
      result = gupshup.parseSendResponse(await gupshup.getTransport()(req));
    } catch (e) {
      const attempts = (msg.attempts || 0) + 1;
      if (e.transient && attempts < MAX_ATTEMPTS) {
        const data = { attempts, nextRetryAt: new Date(Date.now() + BACKOFF_MS[attempts - 1]), errorMessage: null };
        await q(UID.message).update({ where: { id: msg.id }, data });
        return { retry: true, attempts };
      }
      await q(UID.message).update({ where: { id: msg.id }, data: { attempts } });
      await markFailed(orgId, msg, e.message);
      return { failed: true, code: e.code };
    }
    const data = { status: 'sent', providerMessageId: result.providerMessageId, dedupeKey: `${ch.id}:${result.providerMessageId}`, attempts: (msg.attempts || 0) + 1, nextRetryAt: null, errorMessage: null };
    await q(UID.message).update({ where: { id: msg.id }, data });
    publishUpdate(orgId, { ...msg, ...data });
    const early = pending.get(result.providerMessageId);
    if (early) {
      pending.delete(result.providerMessageId);
      for (const ev of early.events) await applyStatus(orgId, ch.id, ev);
    }
    return { sent: true, providerMessageId: result.providerMessageId };
  });
}

/** Cron: retry transient failures whose backoff elapsed, and pick up queued messages nobody dispatched. */
async function retryDue({ now = new Date() } = {}) {
  const stale = new Date(+now - STALE_QUEUED_MS);
  const rows = await q(UID.message).findMany({
    where: {
      direction: 'outbound', status: 'queued', providerMessageId: { $null: true },
      $or: [{ nextRetryAt: { $lte: now } }, { nextRetryAt: { $null: true }, createdAt: { $lt: stale } }],
    },
    populate: { organization: true, conversation: { populate: { channel: true } } },
    limit: 100,
  });
  let n = 0;
  for (const m of rows) {
    const ch = m.conversation?.channel;
    if (ch?.type !== 'whatsapp' || ch?.provider !== 'gupshup' || !m.organization?.id) continue;
    await dispatch({ orgId: m.organization.id, messageId: m.id });
    n += 1;
  }
  return n;
}

// ---- webhook -------------------------------------------------------------------------------------
/**
 * @returns {Promise<{status: number, body: object}>}
 * 404 for an unknown channel or a wrong secret (same answer, nothing to enumerate); 5xx makes Gupshup retry,
 * which is safe because inbound ingestion is idempotent by (channel, providerMessageId) and status updates only move forward.
 */
async function handleWebhook({ channelId, urlSecret, rawBody, signature, body, urlOnly = false }) {
  const id = Number(channelId);
  const channel = Number.isInteger(id) ? await q(UID.channel).findOne({ where: { id }, populate: { organization: true } }) : null;
  const notFound = { status: 404, body: { error: { status: 404, name: 'NotFoundError', message: 'Not found' } } };
  if (!channel || channel.type !== 'whatsapp' || channel.provider !== 'gupshup' || channel.status === 'disabled' || !channel.organization?.id) return notFound;
  let creds;
  try {
    creds = channel.credentialsEncrypted ? decryptCredentials(channel.credentialsEncrypted) : null;
  } catch {
    return notFound;
  }
  if (!creds || !gupshup.verifyWebhook({ creds, urlSecret, rawBody, signature, urlOnly })) return notFound;

  if (!urlOnly) require('./onboarding').touchWebhook(channel); // C4: "last webhook received" for the channel health panel
  const ev = gupshup.parseWebhook(body);
  const org = channel.organization;
  if (ev.kind === 'message') {
    const I = require('../connect-inbox');
    const r = await I.ingestInboundMessage({
      org, channel, externalContactId: ev.from,
      message: { ...ev.message, providerMessageId: ev.providerMessageId, sentAt: ev.sentAt, profileName: ev.profileName, phone: ev.from, referral: ev.referral }, // C17
    });
    if (!r.duplicate && ev.message?.interactive?.kind === 'order') { // C16: customer's WhatsApp cart -> order record (never fails the webhook)
      await require('../connect-commerce').onInboundOrder({ org, channel, conversation: r.conversation, message: r.message }).catch((e) => strapi.log.warn(`[connect-commerce] inbound order failed: ${e?.message || e}`));
    }
    return { status: 200, body: { ok: true, duplicate: Boolean(r.duplicate) } };
  }
  if (ev.kind === 'status') {
    const r = await applyStatus(org.id, channel.id, ev);
    if (!r) stash(ev); // may beat our own send response; unknown ids are otherwise ignored
    return { status: 200, body: { ok: true, matched: Boolean(r), applied: Boolean(r?.applied) } };
  }
  if (ev.kind === 'template') {
    const r = await require('./templates').applyProviderStatus(org.id, channel.id, ev);
    return { status: 200, body: { ok: true, matched: Boolean(r) } };
  }
  return { status: 200, body: { ok: true, ignored: ev.reason } };
}

providers.register('whatsapp', 'gupshup', { beforeQueue, dispatch, serviceWindow });

module.exports = { WINDOW_MS, MAX_ATTEMPTS, windowFrom, serviceWindow, beforeQueue, dispatch, retryDue, handleWebhook, applyStatus, gupshup };
