'use strict';

/**
 * Connect (C10): Meta Graph transport for Instagram DM + Facebook Messenger.
 *
 * Two transports with the same shape:
 *  - mock (DEFAULT): deterministic, in-memory, records calls, never touches the network. Used until the
 *    Meta app exists and in every test.
 *  - live: plain fetch against graph.facebook.com. Only selected with META_GRAPH_MODE=live. NOT exercised by
 *    any test (no Meta app credentials yet): verify against a Meta test app before relying on it.
 * Tokens are passed per call and are never logged; GraphError messages never contain them.
 */
const crypto = require('node:crypto');

class GraphError extends Error {
  constructor(message, { status = 502, code = null } = {}) {
    super(message);
    this.name = 'GraphError';
    this.status = status;
    this.code = code;
  }
}

const SCOPES = ['pages_show_list', 'pages_messaging', 'pages_manage_metadata', 'instagram_basic', 'instagram_manage_messages', 'business_management'];
const hint = (t) => (t ? `…${String(t).slice(-4)}` : null);

// ---- mock -------------------------------------------------------------------------------------
function createMockTransport() {
  const calls = [];
  let seq = 0;
  const log = (op, args = {}) => {
    const { token, ...rest } = args;
    calls.push({ op, ...rest, tokenHint: hint(token) });
  };
  return {
    mode: 'mock',
    calls,
    reset() {
      calls.length = 0; // seq keeps counting so message ids stay unique
    },
    authUrl({ state, redirectUri }) {
      log('authUrl', { redirectUri });
      return `https://mock.facebook.invalid/dialog/oauth?state=${encodeURIComponent(state)}&redirect_uri=${encodeURIComponent(redirectUri || '')}`;
    },
    async exchangeCode({ code }) {
      log('exchangeCode', { code });
      if (!/^mock-/.test(String(code || ''))) throw new GraphError('Invalid or expired authorization code', { status: 400, code: 100 });
      return { accessToken: `mock-user-token-${String(code).slice(5)}` };
    },
    async listPages({ token }) {
      log('listPages', { token });
      return [
        { id: 'page_1001', name: 'Mock Coffee Co', accessToken: 'mock-page-token-1001', instagram: { id: 'ig_2001', username: 'mockcoffee' } },
        { id: 'page_1002', name: 'Mock Bakery (no IG)', accessToken: 'mock-page-token-1002', instagram: null },
      ];
    },
    async subscribePage({ pageId, token, fields }) {
      log('subscribePage', { pageId, token, fields });
      return { success: true };
    },
    async getProfile({ userId, platform, token }) {
      log('getProfile', { userId, platform, token });
      return { name: platform === 'instagram' ? `IG user ${String(userId).slice(-4)}` : `Messenger user ${String(userId).slice(-4)}` };
    },
    async sendMessage({ senderId, recipientId, payload, messagingType, tag, token }) {
      log('sendMessage', { senderId, recipientId, payload, messagingType, tag, token });
      if (String(recipientId).startsWith('fail')) throw new GraphError('This person is not available right now', { status: 400, code: 551 });
      seq += 1;
      return { messageId: `mock_mid_${seq}`, recipientId };
    },
  };
}

// ---- live ---------------------------------------------------------------------------------------
function createLiveTransport(env = process.env) {
  const version = env.META_GRAPH_VERSION || 'v21.0';
  const base = `https://graph.facebook.com/${version}`;
  async function call(method, path, { token, query = {}, body } = {}) {
    const url = new URL(`${base}${path}`);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error) throw new GraphError(json.error?.message || `Graph API error (${res.status})`, { status: res.status === 401 ? 401 : 400, code: json.error?.code ?? null });
    return json;
  }
  return {
    mode: 'live',
    authUrl({ state, redirectUri }) {
      const u = new URL(`https://www.facebook.com/${version}/dialog/oauth`);
      u.search = new URLSearchParams({ client_id: env.META_APP_ID || '', redirect_uri: redirectUri || '', state, scope: SCOPES.join(','), response_type: 'code' }).toString();
      return u.toString();
    },
    async exchangeCode({ code, redirectUri }) {
      const r = await call('GET', '/oauth/access_token', { query: { client_id: env.META_APP_ID || '', client_secret: env.META_APP_SECRET || '', redirect_uri: redirectUri || '', code } });
      return { accessToken: r.access_token };
    },
    async listPages({ token }) {
      const r = await call('GET', '/me/accounts', { token, query: { fields: 'id,name,access_token,instagram_business_account{id,username}', limit: '50' } });
      return (r.data || []).map((p) => ({ id: p.id, name: p.name, accessToken: p.access_token, instagram: p.instagram_business_account ? { id: p.instagram_business_account.id, username: p.instagram_business_account.username || null } : null }));
    },
    async subscribePage({ pageId, token, fields }) {
      return call('POST', `/${pageId}/subscribed_apps`, { token, query: { subscribed_fields: fields.join(',') } });
    },
    async getProfile({ userId, platform, token }) {
      const r = await call('GET', `/${userId}`, { token, query: { fields: platform === 'instagram' ? 'name,username' : 'first_name,last_name,name' } });
      return { name: r.name || [r.first_name, r.last_name].filter(Boolean).join(' ') || r.username || null };
    },
    async sendMessage({ senderId, recipientId, payload, messagingType, tag, token }) {
      const body = { recipient: { id: recipientId }, messaging_type: messagingType, message: payload, ...(tag ? { tag } : {}) };
      const r = await call('POST', `/${senderId}/messages`, { token, body });
      return { messageId: r.message_id, recipientId: r.recipient_id };
    },
  };
}

// ---- selection ------------------------------------------------------------------------------------
let override = null;
let mock = null;
/** Tests inject their own transport; pass null to go back to env selection. */
function setTransport(t) {
  override = t;
}
function getTransport() {
  if (override) return override;
  if (String(process.env.META_GRAPH_MODE || 'mock').toLowerCase() === 'live') return createLiveTransport();
  return (mock = mock || createMockTransport());
}

module.exports = { GraphError, SCOPES, createMockTransport, createLiveTransport, setTransport, getTransport, hint, _id: () => crypto.randomUUID() };
