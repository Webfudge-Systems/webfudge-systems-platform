'use strict';

/**
 * Connect (C12): Gupshup Enterprise SMS adapter. Pure request builders, response / callback parsing and the transport.
 * No database access here. Written from Gupshup's public SMS gateway docs and NOT verified against a live account:
 *   send:  POST https://enterprise.smsgupshup.com/GatewayAPI/rest  (form: method=SendMessage, send_to, msg, msg_type=TEXT,
 *          userid, auth_scheme=plain, password, v=1.1, format=json, mask=<sender header>, principalEntityId, dltTemplateId)
 *          -> {"response":{"status":"success","id":"...","phone":"...","details":"..."}}
 *   MO (inbound) and DLR (delivery report) callbacks are configured in the Gupshup panel to point at our webhook URL.
 *   Their exact parameter names differ per account setup, so parseWebhook accepts the common spellings.
 * Transport: mock by default (and always under NODE_ENV=test); the real one (plain fetch) needs SMS_TRANSPORT=live.
 * Credentials are never logged. A different SMS provider = another module with the same four exports (see ./index.js).
 */
const DEFAULT_BASE = 'https://enterprise.smsgupshup.com/GatewayAPI/rest';
const fail = (status, message, code, extra = {}) => Object.assign(new Error(message), { status, code, ...extra });
const digits = (p) => String(p || '').replace(/\D/g, '');

const resolveCredentials = (c = {}) => ({
  userId: c.userId || '', password: c.password || '', senderId: String(c.senderId || '').trim(), principalEntityId: String(c.principalEntityId || '').trim(),
  baseUrl: (c.baseUrl || process.env.GUPSHUP_SMS_API_BASE || DEFAULT_BASE).replace(/\/+$/, ''),
});

/** @returns {{method, url, headers, form}} Throws 400 for unsendable input. */
function buildSendRequest({ creds, to, text, dltTemplateId }) {
  const c = resolveCredentials(creds);
  if (!c.userId || !c.password) throw fail(400, 'SMS provider login is not configured', 'NOT_CONFIGURED');
  const dest = digits(to);
  if (dest.length < 8) throw fail(400, 'Invalid recipient number', 'BAD_RECIPIENT');
  if (!String(text || '').trim()) throw fail(400, 'Empty message', 'EMPTY');
  const form = {
    method: 'SendMessage', send_to: dest, msg: String(text), msg_type: /[^\x00-\x7f]/.test(text) ? 'UNICODE_TEXT' : 'TEXT',
    userid: c.userId, auth_scheme: 'plain', password: c.password, v: '1.1', format: 'json',
    ...(c.senderId ? { mask: c.senderId } : {}), ...(c.principalEntityId ? { principalEntityId: c.principalEntityId } : {}), ...(dltTemplateId ? { dltTemplateId: String(dltTemplateId) } : {}),
  };
  return { method: 'POST', url: c.baseUrl, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, form };
}

/** @returns {{providerMessageId: string}}; throws with `.transient` for retryable failures. */
function parseSendResponse(res) {
  const r = res?.response || res || {};
  const ok = String(r.status || '').toLowerCase() === 'success' && r.id;
  if (ok) return { providerMessageId: String(r.id) };
  const detail = String(r.details || r.message || 'The SMS provider rejected the message').slice(0, 250);
  const transient = /throttl|busy|try again|temporar|timeout|queue/i.test(detail) || /^5\d\d$/.test(String(res?.httpStatus || ''));
  throw fail(502, detail, String(r.id || 'SMS_REJECTED'), { transient });
}

const STATUS = { delivered: 'delivered', success: 'delivered', submitted: 'sent', sent: 'sent', failed: 'failed', undelivered: 'failed', rejected: 'failed', expired: 'failed', blocked: 'failed', dnd: 'failed' };
const first = (o, ...keys) => keys.map((k) => o[k]).find((v) => v !== undefined && v !== null && v !== '');

/** Callback params (query + body merged) -> { kind: 'message'|'status'|'ignored', ... }. */
function parseWebhook(params = {}) {
  const text = first(params, 'message', 'text', 'msg', 'content');
  const from = first(params, 'mobile', 'from', 'sender', 'srcAddr', 'msisdn');
  const id = first(params, 'externalId', 'messageId', 'message_id', 'id', 'transactionId');
  const st = first(params, 'status', 'deliveryStatus', 'delivery_status', 'dlrStatus');
  if (text && from && !st) {
    const ts = first(params, 'timestamp', 'date', 'receivedAt', 'deliveredTS');
    const at = ts ? new Date(/^\d{10,13}$/.test(String(ts)) ? Number(String(ts).length === 10 ? ts * 1000 : ts) : ts) : new Date();
    return { kind: 'message', from: String(from), text: String(text), providerMessageId: id ? String(id) : null, sentAt: Number.isNaN(+at) ? new Date() : at };
  }
  if (st && id) {
    const mapped = STATUS[String(st).toLowerCase()];
    if (!mapped) return { kind: 'ignored', reason: 'unknown_status' };
    return { kind: 'status', providerMessageId: String(id), status: mapped, errorMessage: mapped === 'failed' ? String(first(params, 'cause', 'reason', 'errorMessage') || 'Delivery failed').slice(0, 200) : null };
  }
  return { kind: 'ignored', reason: 'unrecognised' };
}

// ---- transports -----------------------------------------------------------------------------------
function createMockTransport() {
  const calls = [];
  let seq = 0;
  const flaked = new Set();
  const fn = async (req) => {
    const { password, ...safe } = req.form;
    calls.push({ ...req, form: { ...safe, password: password ? '••••' : '' } });
    const to = req.form.send_to;
    if (to.endsWith('0000')) return { response: { status: 'error', id: '102', details: 'Invalid number' } };
    if (to.endsWith('5000') && !flaked.has(to)) { flaked.add(to); throw fail(503, 'SMS provider unavailable', 'HTTP_503', { transient: true }); }
    seq += 1;
    return { response: { status: 'success', id: `mock-sms-${seq}`, phone: to, details: 'Message accepted' } };
  };
  fn.mode = 'mock';
  fn.calls = calls;
  fn.reset = () => { calls.length = 0; flaked.clear(); };
  return fn;
}

function createLiveTransport(fetchImpl = globalThis.fetch) {
  const fn = async (req) => {
    let res;
    try {
      res = await fetchImpl(req.url, { method: req.method, headers: req.headers, body: new URLSearchParams(req.form).toString(), signal: AbortSignal.timeout(15000) });
    } catch (e) {
      throw fail(502, `SMS provider unreachable: ${e.name === 'TimeoutError' ? 'timed out' : 'network error'}`, 'NETWORK', { transient: true });
    }
    let json = null;
    try { json = await res.json(); } catch { /* not json */ }
    if (!res.ok && !json) throw fail(502, `SMS provider error (${res.status})`, `HTTP_${res.status}`, { transient: res.status >= 500 || res.status === 429 });
    return json ? { ...json, httpStatus: res.status } : { response: { status: 'error', details: `HTTP ${res.status}` }, httpStatus: res.status };
  };
  fn.mode = 'live';
  return fn;
}

let override = null;
let mock = null;
const setTransport = (fn) => { override = fn || null; };
function getTransport() {
  if (override) return override;
  if (process.env.SMS_TRANSPORT === 'live' && process.env.NODE_ENV !== 'test') return createLiveTransport();
  return (mock = mock || createMockTransport());
}

module.exports = { resolveCredentials, buildSendRequest, parseSendResponse, parseWebhook, getTransport, setTransport, createMockTransport, createLiveTransport, digits };
