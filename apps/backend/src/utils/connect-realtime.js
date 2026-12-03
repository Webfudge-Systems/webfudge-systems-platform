'use strict';

/**
 * Connect (C2): per-org realtime events for the inbox (served over SSE).
 * In-process EventEmitter; when Redis is configured events also go through Redis pub/sub so every
 * API instance reaches its own SSE clients. Without Redis, only one API instance is supported.
 */
const { EventEmitter } = require('node:events');
const crypto = require('node:crypto');
const redis = require('./redis');

const bus = new EventEmitter();
bus.setMaxListeners(0);
const INSTANCE = crypto.randomBytes(6).toString('hex');
const CHANNEL = 'connect:events';
let subscribing = false;

const local = (orgId, event) => bus.emit(`org:${orgId}`, event);

async function startSubscriber() {
  if (subscribing || !redis.isRedisConfigured()) return;
  subscribing = true;
  try {
    const client = await redis.getClient();
    if (!client) return;
    const sub = client.duplicate();
    sub.on('error', () => {});
    await sub.connect();
    await sub.subscribe(CHANNEL, (raw) => {
      try {
        const m = JSON.parse(raw);
        if (m.origin !== INSTANCE) local(m.orgId, m.event);
      } catch {
        /* ignore malformed */
      }
    });
  } catch {
    subscribing = false;
  }
}

/** @param {{type: string, [k: string]: any}} event e.g. {type:'message.created', conversationId, message} */
function publish(orgId, event) {
  const payload = { ...event, at: new Date().toISOString() };
  local(orgId, payload);
  if (redis.isRedisConfigured()) {
    redis
      .getClient()
      .then((c) => c && c.publish(CHANNEL, JSON.stringify({ origin: INSTANCE, orgId, event: payload })))
      .catch(() => {});
  }
}

/** @returns {() => void} unsubscribe */
function subscribe(orgId, fn) {
  startSubscriber();
  bus.on(`org:${orgId}`, fn);
  return () => bus.off(`org:${orgId}`, fn);
}

module.exports = { publish, subscribe };
