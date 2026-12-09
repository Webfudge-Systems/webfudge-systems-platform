'use strict';

/**
 * G17 telephony HTTP transport. Adapters never call fetch directly, they call getTransport().request().
 *   real  : global fetch to the provider (production)
 *   mock  : records every request and answers with a canned provider response. Used when
 *           CALLING_TRANSPORT=mock, in NODE_ENV=test, or when a test injects one with setTransport().
 * A request is { method, url, headers, body (string), basicAuth: { user, pass } }.
 * A response is { status, body } where body is parsed JSON when the provider returned JSON, else text.
 */
const crypto = require('node:crypto');

let override = null;
let mockInstance = null;

function defaultMockResponse(req) {
  const id = `mock-${crypto.randomBytes(6).toString('hex')}`;
  if (/knowlarity/i.test(req.url)) return { status: 200, body: { success: { message: 'Call initiated', call_id: id } } };
  return { status: 200, body: { Call: { Sid: id, Status: 'queued' } } };
}

function createMockTransport(respond = defaultMockResponse) {
  const t = {
    kind: 'mock',
    requests: [],
    respond,
    async request(req) {
      t.requests.push(req);
      return t.respond(req);
    },
  };
  return t;
}

const realTransport = {
  kind: 'real',
  async request({ method = 'POST', url, headers = {}, body, basicAuth }) {
    const h = { ...headers };
    if (basicAuth) h.Authorization = `Basic ${Buffer.from(`${basicAuth.user}:${basicAuth.pass}`).toString('base64')}`;
    const res = await fetch(url, { method, headers: h, body, signal: AbortSignal.timeout(15000) });
    const text = await res.text();
    let parsed = text;
    try { parsed = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, body: parsed };
  },
};

function getTransport() {
  if (override) return override;
  if (String(process.env.CALLING_TRANSPORT || '').toLowerCase() === 'mock' || process.env.NODE_ENV === 'test') {
    mockInstance = mockInstance || createMockTransport();
    return mockInstance;
  }
  return realTransport;
}

/** Tests: inject (or clear with null) a transport. */
function setTransport(t) {
  override = t || null;
}

module.exports = { getTransport, setTransport, createMockTransport, realTransport };
