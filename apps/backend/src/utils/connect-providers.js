'use strict';

/**
 * Connect: provider adapter registry. connect-inbox.js calls these hooks around every outbound
 * message; a channel is served by the adapter registered for its (type, provider).
 * Adapter shape: { beforeQueue?({orgId, conversation, message}), dispatch?({orgId, messageId}), serviceWindow?(conversation) }.
 * Register new adapters in ADAPTER_MODULES (one line each).
 */
const ADAPTER_MODULES = ['./connect-whatsapp', './connect-email', './connect-sms']; // C5 Gupshup WhatsApp. C12 email + SMS. Other channels append here.

const adapters = new Map();
let loaded = false;

const register = (type, provider, adapter) => adapters.set(`${type}:${provider}`, adapter);

function load() {
  if (loaded) return;
  loaded = true;
  for (const m of ADAPTER_MODULES) require(m);
}

function adapterFor(channel) {
  load();
  return channel?.type && channel?.provider ? adapters.get(`${channel.type}:${channel.provider}`) || null : null;
}

const channelOf = async (conversation) => {
  const ch = conversation?.channel;
  if (ch && typeof ch === 'object' && ch.type) return ch;
  const id = typeof ch === 'object' ? ch?.id : ch;
  return id ? strapi.db.query('api::connect.channel').findOne({ where: { id } }) : null;
};

/** Throws (with `.status`) when the message must not be queued, e.g. WhatsApp free-form outside the 24h window. */
async function beforeQueue({ orgId, conversation, message }) {
  const a = adapterFor(await channelOf(conversation));
  if (a?.beforeQueue) await a.beforeQueue({ orgId, conversation, message });
}

/** Fire and forget: delivery problems are recorded on the message (status / retry), never thrown at the caller. */
function dispatch({ orgId, conversation, messageId }) {
  return (async () => {
    const a = adapterFor(await channelOf(conversation));
    if (a?.dispatch) await a.dispatch({ orgId, messageId });
  })().catch((e) => strapi.log.warn(`[connect] dispatch failed for message ${messageId}: ${e?.message || e}`));
}

/** Per-conversation 24h service-window view for the UI (sync; uses conversation.lastInboundAt). */
function serviceWindow(conversation) {
  const ch = conversation?.channel;
  const a = ch && typeof ch === 'object' ? adapterFor(ch) : null;
  return a?.serviceWindow ? a.serviceWindow(conversation) : { required: false, open: true, expiresAt: null };
}

module.exports = { register, adapterFor, beforeQueue, dispatch, serviceWindow };
