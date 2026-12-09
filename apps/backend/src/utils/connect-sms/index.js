'use strict';

/**
 * Connect (C12): SMS in the shared inbox. Registered for channels with type=sms, provider=gupshup (Gupshup Enterprise SMS).
 *  - DLT (India): outbound SMS must use a template registered on DLT. A channel keeps its registered templates in
 *    config.dltTemplates [{ id, name, body, category }] (body keeps the {#var#} slots); the agent sends a template + params.
 *    Free-form text is refused unless the channel has config.allowFreeForm (for numbers outside India).
 *  - beforeQueue: DLT / recipient checks. The template's stored category REPLACES whatever the client claimed, so the C20
 *    consent gate (marketing needs opt-in, STOP blocks) cannot be dodged by labelling a promotion "utility".
 *  - dispatch / retryDue / handleWebhook: same shape as C5 WhatsApp (DB-backed queue, idempotent inbound, forward-only statuses).
 * Provider specifics live in ./gupshup-sms (swap that module for another SMS provider). Every query carries the organization id.
 */
const crypto = require('node:crypto');
const providers = require('../connect-providers');
const { encryptCredentials, decryptCredentials } = require('../connect-crypto');
const { normalizePhone } = require('../connect-phone');
const { safeEqual } = require('../email-sync/config');
const sms = require('./gupshup-sms');

const UID = { channel: 'api::connect.channel', message: 'api::connect.message' };
const q = (uid) => strapi.db.query(uid);
const PROVIDER = 'gupshup';
const MAX_ATTEMPTS = 5;
const BACKOFF_MS = [60e3, 5 * 60e3, 15 * 60e3, 60 * 60e3, 3 * 3600e3];
const STALE_QUEUED_MS = 2 * 60e3;
const RANK = { queued: 0, sent: 1, delivered: 2 };
const CATEGORIES = ['utility', 'authentication', 'marketing'];
const MAX_TEXT = 1000;
const fail = (status, message, code, extra = {}) => Object.assign(new Error(message), { status, code, ...extra });
const handles = (ch) => ch?.type === 'sms' && ch?.provider === PROVIDER;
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

// ---- DLT templates ---------------------------------------------------------------------------------
const SLOT = /\{#\s*var\s*#\}/gi;
const slotCount = (body) => (String(body || '').match(SLOT) || []).length;
/** Fills the {#var#} slots in order. Throws 422 when params are missing. */
function renderTemplate(body, params = []) {
  const list = (Array.isArray(params) ? params : []).map((p) => String(p ?? ''));
  if (list.length < slotCount(body)) throw fail(422, `This DLT template needs ${slotCount(body)} value(s) for its {#var#} slots.`, 'DLT_PARAMS');
  let i = 0;
  return String(body).replace(SLOT, () => list[i++]);
}
const templatesOf = (ch) => (Array.isArray(ch?.config?.dltTemplates) ? ch.config.dltTemplates : []);
const findTemplate = (ch, id) => templatesOf(ch).find((t) => String(t.id) === String(id));

async function ownedChannel(orgId, channelId) {
  const ch = await q(UID.channel).findOne({ where: { id: channelId, organization: orgId, type: 'sms', provider: PROVIDER } });
  if (!ch) throw fail(404, 'SMS channel not found');
  return ch;
}

async function addTemplate({ orgId, channelId, id, name, body, category }) {
  const ch = await ownedChannel(orgId, channelId);
  const tid = String(id || '').trim();
  if (!/^[A-Za-z0-9_-]{4,40}$/.test(tid)) throw fail(400, 'The DLT template id looks wrong (letters, digits, - and _, 4 to 40 characters)');
  const text = String(body || '').trim();
  if (!text || text.length > MAX_TEXT) throw fail(400, `The template text is required (up to ${MAX_TEXT} characters)`);
  if (!CATEGORIES.includes(category)) throw fail(400, `category must be one of ${CATEGORIES.join(', ')}`);
  const tpl = { id: tid, name: String(name || tid).trim().slice(0, 80), body: text, category };
  const rest = templatesOf(ch).filter((t) => String(t.id) !== tid);
  await q(UID.channel).update({ where: { id: ch.id }, data: { config: { ...(ch.config || {}), dltTemplates: [...rest, tpl].slice(0, 200) } } });
  return tpl;
}

async function removeTemplate({ orgId, channelId, id }) {
  const ch = await ownedChannel(orgId, channelId);
  const rest = templatesOf(ch).filter((t) => String(t.id) !== String(id));
  if (rest.length === templatesOf(ch).length) throw fail(404, 'Template not found');
  await q(UID.channel).update({ where: { id: ch.id }, data: { config: { ...(ch.config || {}), dltTemplates: rest } } });
  return { removed: true };
}

// ---- connect -----------------------------------------------------------------------------------------
const newSecret = () => crypto.randomBytes(24).toString('base64url');
function webhookUrl(channelId, secret) {
  const base = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  return `${base ? `${base}/api/connect-sms/webhook` : '/api/connect-sms/webhook'}/${channelId}/${secret}`;
}

/** Creates (or updates, same sender) the SMS channel. The webhook URL (with its secret) is returned once. */
async function connect({ orgId, name, creds, country, allowFreeForm }) {
  const c = sms.resolveCredentials(creds);
  if (!c.userId || !c.password) throw fail(400, 'The SMS provider user id and password are required');
  if (!c.senderId) throw fail(400, 'The DLT-approved sender id (header) is required');
  const dup = await q(UID.channel).findOne({ where: { type: 'sms', externalId: c.senderId, organization: { $ne: orgId } } });
  if (dup) throw fail(400, 'This sender id is already connected to another organization');
  const secret = newSecret();
  const stored = { userId: c.userId, password: c.password, senderId: c.senderId, principalEntityId: c.principalEntityId, webhookSecret: secret };
  const cols = { credentialsEncrypted: encryptCredentials(stored), credentialsMeta: { fields: { userId: c.userId.length >= 12 ? `••••${c.userId.slice(-4)}` : '••••', password: '••••', senderId: c.senderId, principalEntityId: c.principalEntityId ? '••••' : '' } } };
  const existing = await q(UID.channel).findOne({ where: { organization: orgId, type: 'sms', externalId: c.senderId } });
  const config = { ...(existing?.config || {}), country: String(country || existing?.config?.country || 'IN').toUpperCase(), allowFreeForm: Boolean(allowFreeForm), dltTemplates: templatesOf(existing) };
  const row = existing
    ? await q(UID.channel).update({ where: { id: existing.id }, data: { ...cols, name: name || existing.name, provider: PROVIDER, status: 'active', config } })
    : await q(UID.channel).create({ data: { name: String(name || `SMS · ${c.senderId}`).slice(0, 120), type: 'sms', provider: PROVIDER, externalId: c.senderId, status: 'active', organization: orgId, config, ...cols } });
  return { channel: row, webhookUrl: webhookUrl(row.id, secret) };
}

async function rotateSecret({ orgId, channelId }) {
  const ch = await ownedChannel(orgId, channelId);
  const creds = { ...decryptCredentials(ch.credentialsEncrypted), webhookSecret: newSecret() };
  await q(UID.channel).update({ where: { id: ch.id }, data: { credentialsEncrypted: encryptCredentials(creds) } });
  return { webhookUrl: webhookUrl(ch.id, creds.webhookSecret) };
}

function status() {
  const t = sms.getTransport();
  return { mode: t.mode, live: t.mode === 'live', webhookBase: process.env.PUBLIC_URL ? `${String(process.env.PUBLIC_URL).replace(/\/+$/, '')}/api/connect-sms/webhook` : null };
}

// ---- hooks ----------------------------------------------------------------------------------------------
/** UI view: with DLT enforced only a registered template can be sent (the composer shows its template form). */
function serviceWindow(conversation) {
  if (conversation?.channel?.config?.allowFreeForm) return { required: false, open: true, expiresAt: null };
  return { required: true, open: false, expiresAt: null, templateOnly: true, notice: 'SMS in India must use a DLT-registered template. Choose one of this channel\'s registered templates.' };
}

const recipientOf = (conv, country = 'IN') => normalizePhone(conv?.externalContactId || conv?.contact?.phone, country);

async function beforeQueue({ conversation, message }) {
  const ch = conversation?.channel;
  if (!recipientOf(conversation, ch?.config?.country)) throw fail(422, 'This conversation has no valid phone number to text.', 'NO_RECIPIENT');
  if (message.type === 'media' || message.type === 'interactive') throw fail(422, 'SMS carries plain text only.', 'UNSUPPORTED_TYPE');
  if (message.type === 'template') {
    const tpl = findTemplate(ch, message.template?.id);
    if (!tpl) throw fail(422, 'This template is not registered on the channel. Add its DLT template first.', 'DLT_TEMPLATE_UNKNOWN');
    const text = renderTemplate(tpl.body, message.template?.params);
    if (text.length > MAX_TEXT) throw fail(422, `The message is longer than ${MAX_TEXT} characters.`, 'TOO_LONG');
    // the nested template object is shared with the caller: the stored category wins over the client's claim (C20 consent gate reads it)
    Object.assign(message.template, { id: tpl.id, name: tpl.name, category: tpl.category });
    return;
  }
  if (!ch?.config?.allowFreeForm) throw fail(422, 'SMS in India must use a DLT-registered template. Send one of the channel\'s registered templates.', 'DLT_TEMPLATE_REQUIRED', { templateRequired: true });
  if (String(message.body || '').length > MAX_TEXT) throw fail(422, `The message is longer than ${MAX_TEXT} characters.`, 'TOO_LONG');
}

const publish = (orgId, msg) => require('../connect-realtime').publish(orgId, { type: 'message.updated', conversationId: msg.conversation?.id ?? msg.conversation, message: require('../connect-inbox').serializeMessage(msg) });
async function markFailed(orgId, msg, errorMessage) {
  const data = { status: 'failed', errorMessage: String(errorMessage).slice(0, 300), nextRetryAt: null };
  await q(UID.message).update({ where: { id: msg.id }, data });
  publish(orgId, { ...msg, ...data });
}

const pending = new Map(); // delivery reports that beat our own send response: providerMessageId -> { at, events }
function stash(ev) {
  const now = Date.now();
  for (const [k, v] of pending) if (now - v.at > 120e3) pending.delete(k);
  const e = pending.get(ev.providerMessageId) || { at: now, events: [] };
  e.events.push(ev);
  pending.set(ev.providerMessageId, e);
}

async function applyStatus(orgId, channelId, ev) {
  const msg = await q(UID.message).findOne({ where: { organization: orgId, channel: channelId, direction: 'outbound', providerMessageId: ev.providerMessageId }, populate: { conversation: true } });
  if (!msg) return null;
  const cur = msg.status;
  const ok = ev.status === 'failed' ? cur === 'queued' || cur === 'sent' : cur !== 'failed' && RANK[ev.status] > (RANK[cur] ?? -1);
  if (!ok) return { id: msg.id, applied: false };
  const data = { status: ev.status, ...(ev.status === 'failed' ? { errorMessage: ev.errorMessage || 'Delivery failed' } : {}) };
  await q(UID.message).update({ where: { id: msg.id }, data });
  publish(orgId, { ...msg, ...data });
  return { id: msg.id, applied: true };
}

/** Sends one queued SMS. Safe to call twice: a message that already has a providerMessageId is never sent again. */
async function dispatch({ orgId, messageId }) {
  return withLock(`sms:send:${messageId}`, async () => {
    const msg = await q(UID.message).findOne({ where: { id: messageId, organization: orgId }, populate: { conversation: { populate: { contact: true, channel: true } } } });
    if (!msg || msg.direction !== 'outbound' || msg.status !== 'queued' || msg.providerMessageId) return { skipped: true };
    const conv = msg.conversation;
    const ch = conv?.channel;
    if (!handles(ch) || ch.status === 'disabled') return { skipped: true };
    const t = sms.getTransport();
    if (t.mode === 'mock' && process.env.NODE_ENV === 'production') { await markFailed(orgId, msg, 'SMS sending is not enabled on this server'); return { failed: true, code: 'NOT_CONFIGURED' }; }
    let creds;
    try { creds = decryptCredentials(ch.credentialsEncrypted); } catch { await markFailed(orgId, msg, 'Channel credentials cannot be read'); return { failed: true, code: 'BAD_CREDENTIALS' }; }
    const to = recipientOf(conv, ch.config?.country);
    let text = String(msg.body || '');
    let dltTemplateId;
    try {
      if (msg.type === 'template') {
        const tpl = findTemplate(ch, msg.template?.id);
        if (!tpl) throw fail(422, 'The DLT template was removed before this message was sent', 'DLT_TEMPLATE_UNKNOWN');
        text = renderTemplate(tpl.body, msg.template?.params);
        dltTemplateId = tpl.id;
      } else if (!ch.config?.allowFreeForm) {
        throw fail(422, 'SMS in India must use a DLT-registered template', 'DLT_TEMPLATE_REQUIRED');
      }
      if (!to) throw fail(422, 'No valid phone number', 'NO_RECIPIENT');
    } catch (e) {
      await markFailed(orgId, msg, e.message);
      return { failed: true, code: e.code };
    }
    let result;
    try {
      result = sms.parseSendResponse(await t(sms.buildSendRequest({ creds, to, text, dltTemplateId })));
    } catch (e) {
      const attempts = (msg.attempts || 0) + 1;
      if (e.transient && attempts < MAX_ATTEMPTS) {
        await q(UID.message).update({ where: { id: msg.id }, data: { attempts, nextRetryAt: new Date(Date.now() + BACKOFF_MS[attempts - 1]), errorMessage: null } });
        return { retry: true, attempts };
      }
      await q(UID.message).update({ where: { id: msg.id }, data: { attempts } });
      await markFailed(orgId, msg, e.message);
      return { failed: true, code: e.code };
    }
    const data = { status: 'sent', body: text, providerMessageId: result.providerMessageId, dedupeKey: `${ch.id}:${result.providerMessageId}`, attempts: (msg.attempts || 0) + 1, nextRetryAt: null, errorMessage: null };
    await q(UID.message).update({ where: { id: msg.id }, data });
    publish(orgId, { ...msg, ...data });
    const early = pending.get(result.providerMessageId);
    if (early) {
      pending.delete(result.providerMessageId);
      for (const ev of early.events) await applyStatus(orgId, ch.id, ev);
    }
    return { sent: true, providerMessageId: result.providerMessageId };
  });
}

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

/**
 * Inbound SMS (MO) and delivery reports. 404 for an unknown channel or wrong secret (same answer, nothing to enumerate).
 * Idempotent: inbound by (channel, provider id) when the provider sends one, statuses only move forward.
 */
async function handleWebhook({ channelId, secret, params }) {
  const notFound = { status: 404, body: { error: { status: 404, name: 'NotFoundError', message: 'Not found' } } };
  const id = Number(channelId);
  const channel = Number.isInteger(id) ? await q(UID.channel).findOne({ where: { id }, populate: { organization: true } }) : null;
  if (!channel || !handles(channel) || channel.status === 'disabled' || !channel.organization?.id) return notFound;
  let creds;
  try { creds = decryptCredentials(channel.credentialsEncrypted); } catch { return notFound; }
  if (!creds.webhookSecret || !safeEqual(secret, creds.webhookSecret)) return notFound;

  const ev = sms.parseWebhook(params || {});
  const org = channel.organization;
  if (ev.kind === 'message') {
    const from = normalizePhone(ev.from, channel.config?.country || 'IN');
    if (!from) return { status: 200, body: { ok: true, ignored: 'bad_sender' } };
    const providerMessageId = ev.providerMessageId || `mo-${crypto.createHash('sha1').update(`${from}|${+ev.sentAt}|${ev.text}`).digest('hex').slice(0, 20)}`;
    const r = await require('../connect-inbox').ingestInboundMessage({ org, channel, externalContactId: from, message: { type: 'text', body: ev.text, providerMessageId, sentAt: ev.sentAt, phone: from } });
    return { status: 200, body: { ok: true, duplicate: Boolean(r.duplicate) } };
  }
  if (ev.kind === 'status') {
    const r = await applyStatus(org.id, channel.id, ev);
    if (!r) stash(ev);
    return { status: 200, body: { ok: true, matched: Boolean(r), applied: Boolean(r?.applied) } };
  }
  return { status: 200, body: { ok: true, ignored: ev.reason } };
}

providers.register('sms', PROVIDER, { beforeQueue, dispatch, serviceWindow });

module.exports = { PROVIDER, handles, status, connect, rotateSecret, addTemplate, removeTemplate, renderTemplate, slotCount, templatesOf, serviceWindow, beforeQueue, dispatch, retryDue, handleWebhook, applyStatus, sms };
