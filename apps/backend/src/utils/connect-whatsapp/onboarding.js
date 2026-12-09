'use strict';

/**
 * Connect (C4): WhatsApp number onboarding. Guided connect, credential validation through the provider adapter,
 * channel health, webhook URL + secret, disconnect / reconnect. Provider-pluggable: add an entry to PROVIDERS
 * (e.g. meta_cloud) and the same flow serves it. Only Gupshup is available today (C5 adapter).
 * Credentials are stored with connect-crypto (AES-256-GCM) and are never returned: only masked hints and the
 * webhook secret (shown to Admin/Owner only, it is the URL the provider calls).
 * Nothing here talks to the network except through gupshup.getTransport() (mock in tests / GUPSHUP_TRANSPORT=mock).
 */
const crypto = require('node:crypto');
const gupshup = require('./gupshup');
const { encryptCredentials, decryptCredentials } = require('../connect-crypto');
const { normalizePhone } = require('../connect-phone');
const I = require('../connect-inbox');

const q = (uid) => strapi.db.query(uid);
const fail = (status, message, code, extra = {}) => Object.assign(new Error(message), { status, code, ...extra });
const WEBHOOK_TOUCH_MS = 60e3;

const PROVIDERS = {
  gupshup: {
    label: 'Gupshup', available: true, webhookPath: (id, secret) => `/api/connect-whatsapp/webhook/${id}/${secret}`,
    fields: [
      { key: 'appName', label: 'Gupshup app name', required: true },
      { key: 'apiKey', label: 'Gupshup API key', required: true, secret: true },
      { key: 'sourceNumber', label: 'WhatsApp business number (with country code)', required: true },
      { key: 'signatureSecret', label: 'Callback signing secret (optional)', required: false, secret: true },
    ],
    validate: (creds) => gupshup.validateCredentials(creds),
  },
  meta_cloud: { label: 'Meta Cloud API (direct)', available: false, fields: [] }, // placeholder: not built, kept so the provider field can switch later
};

const webhookBase = () => String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const providerOf = (name) => {
  const p = PROVIDERS[name || 'gupshup'];
  if (!p) throw fail(400, `Unknown provider "${name}"`, 'BAD_PROVIDER');
  if (!p.available) throw fail(400, `${p.label} is not available yet. Use Gupshup.`, 'PROVIDER_UNAVAILABLE');
  return p;
};

function listProviders() {
  return Object.entries(PROVIDERS).map(([provider, p]) => ({ provider, label: p.label, available: p.available, fields: p.fields }));
}

/** Cleans + checks the form input. Returns the credentials object to validate and store. */
function readCredentials(provider, input = {}) {
  const p = providerOf(provider);
  const creds = {};
  for (const f of p.fields) {
    const v = String(input[f.key] ?? '').trim();
    if (f.required && !v) throw fail(400, `${f.label} is required`, 'MISSING_FIELD', { field: f.key });
    if (v) creds[f.key] = f.key === 'sourceNumber' ? v.replace(/\D/g, '') : v;
  }
  if (creds.sourceNumber !== undefined) {
    const n = normalizePhone(`+${creds.sourceNumber}`);
    if (!n) throw fail(400, 'Enter the WhatsApp number with its country code, digits only (for example 919876543210)', 'BAD_NUMBER', { field: 'sourceNumber' });
    creds.sourceNumber = n.slice(1);
  }
  return creds;
}

/** Proves the credentials with the provider. Never stores anything. */
async function validate(provider, input) {
  const p = providerOf(provider);
  const creds = readCredentials(provider, input);
  const r = await p.validate(creds);
  return { ok: true, number: `+${creds.sourceNumber}`, provider, templates: r.templates ?? null };
}

// ---- views ---------------------------------------------------------------------------------
const meta = (ch) => (ch.config && typeof ch.config === 'object' ? ch.config.onboarding || {} : {});

function state(ch) {
  const m = meta(ch);
  if (ch.status === 'disabled') return 'disconnected';
  if (ch.status === 'error' || m.health?.state === 'error') return 'error';
  return m.lastWebhookAt ? 'live' : 'awaiting_webhook';
}
const STATE_HELP = {
  disconnected: 'Disconnected. Messages are not sent or received. Reconnect with your Gupshup details.',
  error: 'The last check failed. Fix the credentials and reconnect, or check Gupshup.',
  awaiting_webhook: 'Credentials are valid. Paste the webhook URL into your Gupshup app, then send a test message to this number.',
  live: 'Connected and receiving messages.',
};

/** Safe for any org member to read (no secret). */
function describe(ch) {
  const m = meta(ch);
  const st = state(ch);
  const base = webhookBase();
  const hasSecret = Boolean(ch.credentialsEncrypted);
  return {
    id: ch.id, name: ch.name, provider: ch.provider, number: ch.externalId ? `+${ch.externalId}` : null,
    status: ch.status, state: st, help: STATE_HELP[st],
    health: { state: m.health?.state || 'unknown', checkedAt: m.health?.checkedAt || null, error: m.health?.error || null, errorCode: m.health?.errorCode || null, templates: m.health?.templates ?? null },
    lastWebhookAt: m.lastWebhookAt || null, connectedAt: m.connectedAt || null, disconnectedAt: m.disconnectedAt || null,
    webhook: { configured: hasSecret, publicUrlConfigured: Boolean(base), signed: Boolean(m.signed) },
    credentials: I.serializeChannel(ch).credentials,
  };
}

/** Admin/Owner only: the callback URL carries the secret, so it is read on demand and never listed. */
function webhookInfo(ch) {
  const p = PROVIDERS[ch.provider];
  if (!p?.webhookPath || !ch.credentialsEncrypted) throw fail(404, 'No webhook for this channel', 'NO_WEBHOOK');
  const creds = decryptCredentials(ch.credentialsEncrypted);
  if (!creds.webhookSecret) throw fail(404, 'No webhook for this channel', 'NO_WEBHOOK');
  const path = p.webhookPath(ch.id, creds.webhookSecret);
  return { url: `${webhookBase() || '<PUBLIC_URL not set>'}${path}`, path, secret: creds.webhookSecret, publicUrlConfigured: Boolean(webhookBase()), signed: Boolean(creds.signatureSecret), instructions: ['In Gupshup, open your app, then Settings, then Webhooks / Callback URL.', 'Paste the URL above as the callback and enable message and message-event updates.', 'Send "hi" to your WhatsApp number. The status here changes to Connected when it arrives.'] };
}

// ---- persistence -----------------------------------------------------------------------------
const orgChannels = (orgId) => q(I.UID.channel).findMany({ where: { organization: orgId, type: 'whatsapp' }, orderBy: { id: 'asc' } });
const ownChannel = (orgId, id) => q(I.UID.channel).findOne({ where: { id, organization: orgId, type: 'whatsapp' } });

const patchMeta = (ch, patch) => ({ ...(ch.config || {}), onboarding: { ...meta(ch), ...patch } });
const okHealth = (r) => ({ state: 'ok', checkedAt: new Date().toISOString(), error: null, errorCode: null, templates: r.templates ?? null });
const errHealth = (e) => ({ state: 'error', checkedAt: new Date().toISOString(), error: String(e.message).slice(0, 200), errorCode: e.code || 'ERROR', templates: null });

async function assertNumberFree(number, exceptId) {
  const dup = await q(I.UID.channel).findOne({ where: { type: 'whatsapp', externalId: number } });
  if (dup && dup.id !== exceptId) throw fail(409, 'This WhatsApp number is already connected', 'NUMBER_IN_USE');
}

async function connect({ orgId, provider = 'gupshup', name, credentials }) {
  const p = providerOf(provider);
  const creds = readCredentials(provider, credentials);
  const number = creds.sourceNumber;
  await assertNumberFree(number);
  const r = await p.validate(creds);
  creds.webhookSecret = crypto.randomBytes(24).toString('base64url');
  const data = {
    name: String(name || '').trim() || `WhatsApp +${number}`, type: 'whatsapp', provider, externalId: number, status: 'active', organization: orgId,
    ...I.credentialColumns(creds, encryptCredentials),
    config: { onboarding: { health: okHealth(r), connectedAt: new Date().toISOString(), signed: Boolean(creds.signatureSecret) } },
  };
  const ch = await q(I.UID.channel).create({ data });
  return { channel: describe(ch), webhook: webhookInfo(ch) };
}

/** Re-runs the provider check and stores the result. A failed check marks the channel `error` (inbound still works, sends will fail). */
async function checkHealth({ orgId, id }) {
  const ch = await ownChannel(orgId, id);
  if (!ch) throw fail(404, 'Channel not found', 'NOT_FOUND');
  if (ch.status === 'disabled') throw fail(409, 'Channel is disconnected. Reconnect it first.', 'DISCONNECTED');
  let health;
  let status = 'active';
  try {
    health = okHealth(await providerOf(ch.provider).validate(decryptCredentials(ch.credentialsEncrypted)));
  } catch (e) {
    health = errHealth(e);
    if (!e.transient) status = 'error'; // a provider outage must not flag the credentials as bad
  }
  const updated = await q(I.UID.channel).update({ where: { id: ch.id }, data: { status, config: patchMeta(ch, { health }) } });
  return describe(updated);
}

async function disconnect({ orgId, id }) {
  const ch = await ownChannel(orgId, id);
  if (!ch) throw fail(404, 'Channel not found', 'NOT_FOUND');
  // Credentials are wiped: the webhook secret stops working at once. Conversations and messages stay.
  const updated = await q(I.UID.channel).update({ where: { id: ch.id }, data: { status: 'disabled', credentialsEncrypted: null, credentialsMeta: { fields: {} }, config: patchMeta(ch, { disconnectedAt: new Date().toISOString(), health: { state: 'unknown', checkedAt: null, error: null, errorCode: null, templates: null } }) } });
  return describe(updated);
}

/** Reconnect needs the full credentials again (they were wiped on disconnect). The number must match the channel, or it is a new channel. */
async function reconnect({ orgId, id, credentials }) {
  const ch = await ownChannel(orgId, id);
  if (!ch) throw fail(404, 'Channel not found', 'NOT_FOUND');
  const p = providerOf(ch.provider);
  const creds = readCredentials(ch.provider, credentials);
  if (ch.externalId && creds.sourceNumber !== ch.externalId) throw fail(400, `This channel is for +${ch.externalId}. Connect a different number as a new channel.`, 'NUMBER_MISMATCH');
  const r = await p.validate(creds);
  creds.webhookSecret = crypto.randomBytes(24).toString('base64url'); // fresh secret: the old URL stays dead
  const updated = await q(I.UID.channel).update({ where: { id: ch.id }, data: { status: 'active', ...I.credentialColumns(creds, encryptCredentials), config: patchMeta(ch, { health: okHealth(r), connectedAt: new Date().toISOString(), disconnectedAt: null, lastWebhookAt: null, signed: Boolean(creds.signatureSecret) }) } });
  return { channel: describe(updated), webhook: webhookInfo(updated) };
}

async function rotateWebhookSecret({ orgId, id }) {
  const ch = await ownChannel(orgId, id);
  if (!ch || !ch.credentialsEncrypted) throw fail(404, 'Channel not found', 'NOT_FOUND');
  const creds = decryptCredentials(ch.credentialsEncrypted);
  creds.webhookSecret = crypto.randomBytes(24).toString('base64url');
  const updated = await q(I.UID.channel).update({ where: { id: ch.id }, data: { ...I.credentialColumns(creds, encryptCredentials), config: patchMeta(ch, { lastWebhookAt: null }) } });
  return { channel: describe(updated), webhook: webhookInfo(updated) };
}

/** Called by the C5 webhook after a verified callback. Throttled, never throws. */
async function touchWebhook(channel) {
  try {
    const last = meta(channel).lastWebhookAt;
    if (last && Date.now() - new Date(last).getTime() < WEBHOOK_TOUCH_MS) return;
    await q(I.UID.channel).update({ where: { id: channel.id }, data: { config: patchMeta(channel, { lastWebhookAt: new Date().toISOString() }) } });
  } catch (e) {
    strapi.log.warn(`[connect] webhook touch failed for channel ${channel.id}: ${e?.message || e}`);
  }
}

module.exports = { PROVIDERS, listProviders, validate, connect, checkHealth, disconnect, reconnect, rotateWebhookSecret, webhookInfo, describe, orgChannels, ownChannel, touchWebhook, webhookBase };
