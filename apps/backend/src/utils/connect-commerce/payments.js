'use strict';

/**
 * Connect commerce (C16): payment-provider interface for UPI requests inside a chat.
 *
 * A provider is { name, isConfigured(), buildCreateRequest(input) -> req, parseCreateResponse(res) ->
 *   {providerRef, paymentUrl, upiIntent, expiresAt}, verifyWebhook({rawBody, headers}) -> bool,
 *   parseWebhook(body) -> {kind:'payment', providerRef, status, providerPaymentId, amountPaise} | {kind:'ignored'} }.
 * Transport: injectable `(req) -> {status, body}`. NODE_ENV=test / CONNECT_PAYMENTS_TRANSPORT=mock uses the in-process
 * mock, which never touches the network. Real credentials come from env (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET /
 * RAZORPAY_WEBHOOK_SECRET), never from code.
 *
 * NOTE: the Razorpay shapes (Payment Links API, `upi_link: true`) are written from public docs and exercised only
 * against the mock transport. Verify against a Razorpay test account before launch.
 */
const crypto = require('node:crypto');
const razorpay = require('../razorpay');

const fail = (status, message, code, extra = {}) => Object.assign(new Error(message), { status, code, ...extra });
const safeEq = (a, b) => {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
};

// ---- Razorpay (payment link, UPI) -------------------------------------------------------------
const RZP_API = () => process.env.RAZORPAY_API_BASE || 'https://api.razorpay.com/v1';
const RZP_STATUS = { 'payment_link.paid': 'paid', 'payment_link.expired': 'expired', 'payment_link.cancelled': 'cancelled', 'payment.failed': 'failed' };

const razorpayProvider = {
  name: 'razorpay',
  isConfigured: () => razorpay.isConfigured(),
  buildCreateRequest({ amountPaise, currency = 'INR', reference, description, customer = {}, expiresAt, notes = {} }) {
    const body = {
      amount: amountPaise, currency, reference_id: String(reference).slice(0, 40), description: String(description || 'Order payment').slice(0, 2000),
      upi_link: true, notify: { sms: false, email: false }, reminder_enable: false, notes,
      ...(customer.phone || customer.name ? { customer: { ...(customer.name ? { name: customer.name } : {}), ...(customer.phone ? { contact: customer.phone } : {}) } } : {}),
      ...(expiresAt ? { expire_by: Math.floor(+new Date(expiresAt) / 1000) } : {}),
    };
    const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID || ''}:${process.env.RAZORPAY_KEY_SECRET || ''}`).toString('base64');
    return { method: 'POST', url: `${RZP_API()}/payment_links`, headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' }, json: body };
  },
  parseCreateResponse(res) {
    const b = res?.body || {};
    if (res?.status >= 200 && res.status < 300 && b.id && b.short_url) {
      return { providerRef: String(b.id), paymentUrl: String(b.short_url), upiIntent: b.upi_intent || null, expiresAt: b.expire_by ? new Date(b.expire_by * 1000) : null };
    }
    const transient = !res || !res.status || res.status === 429 || res.status >= 500;
    throw fail(transient ? 502 : 422, String(b.error?.description || `Payment provider refused the request (${res?.status ?? 'no response'})`).slice(0, 200), 'PROVIDER_ERROR', { transient });
  },
  verifyWebhook: ({ rawBody, headers = {} }) => razorpay.verifyWebhookSignature(rawBody, headers['x-razorpay-signature']),
  parseWebhook(body) {
    const status = RZP_STATUS[body?.event];
    const link = body?.payload?.payment_link?.entity;
    const pay = body?.payload?.payment?.entity;
    const providerRef = link?.id || pay?.notes?.paymentLinkId;
    if (!status || !providerRef) return { kind: 'ignored', reason: body?.event || 'unknown' };
    return { kind: 'payment', providerRef: String(providerRef), status, providerPaymentId: pay?.id || null, amountPaise: Number(link?.amount_paid || link?.amount || pay?.amount) || null, eventId: body?.id || null };
  },
};

// ---- Mock (tests / local dev; refused in production) ------------------------------------------------
const MOCK_SECRET = () => process.env.CONNECT_MOCK_PAYMENT_SECRET || 'mock-payment-secret';
const mockProvider = {
  name: 'mock',
  isConfigured: () => process.env.NODE_ENV !== 'production' || process.env.CONNECT_PAYMENTS_PROVIDER === 'mock',
  buildCreateRequest: ({ amountPaise, currency = 'INR', reference }) => ({ method: 'POST', url: 'mock://payments/links', headers: {}, json: { amountPaise, currency, reference } }),
  parseCreateResponse(res) {
    const b = res?.body || {};
    if (res?.status === 200 && b.id) return { providerRef: b.id, paymentUrl: b.url, upiIntent: b.upiIntent, expiresAt: null };
    throw fail(502, 'Mock provider failed', 'PROVIDER_ERROR', { transient: true });
  },
  verifyWebhook: ({ rawBody, headers = {} }) => mockProvider.isConfigured() && Boolean(rawBody) && safeEq(headers['x-mock-signature'], mockProvider.sign(rawBody)),
  sign: (raw) => crypto.createHmac('sha256', MOCK_SECRET()).update(raw).digest('hex'),
  parseWebhook(body) {
    if (!body?.providerRef || !['paid', 'failed', 'expired', 'cancelled'].includes(body.status)) return { kind: 'ignored', reason: 'unknown' };
    return { kind: 'payment', providerRef: String(body.providerRef), status: body.status, providerPaymentId: body.providerPaymentId || null, amountPaise: body.amountPaise ?? null, eventId: body.eventId || null };
  },
};

const PROVIDERS = { razorpay: razorpayProvider, mock: mockProvider };

function createMockTransport() {
  const calls = [];
  let n = 0;
  const transport = async (req) => {
    calls.push(req);
    n += 1;
    if (req.url.startsWith('mock://payments/links')) {
      const id = `mock_plink_${Date.now().toString(36)}_${n}`;
      return { status: 200, body: { id, url: `https://pay.example.test/${id}`, upiIntent: `upi://pay?pa=mock@upi&pn=Mock&am=${(req.json.amountPaise / 100).toFixed(2)}&tn=${encodeURIComponent(req.json.reference)}&cu=INR` } };
    }
    if (req.url.endsWith('/payment_links')) {
      const id = `plink_mock${n}`;
      return { status: 200, body: { id, short_url: `https://rzp.example.test/${id}`, upi_intent: `upi://pay?pa=mock@razorpay&am=${(req.json.amount / 100).toFixed(2)}&cu=INR`, amount: req.json.amount, expire_by: req.json.expire_by } };
    }
    return { status: 404, body: {} };
  };
  transport.calls = calls;
  return transport;
}

async function fetchTransport(req) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), Number(process.env.CONNECT_PAYMENTS_TIMEOUT_MS) || 15000);
  try {
    const res = await fetch(req.url, { method: req.method, headers: req.headers, body: JSON.stringify(req.json), signal: ctl.signal });
    let body = null;
    try { body = await res.json(); } catch { /* non-json */ }
    return { status: res.status, body };
  } catch {
    return { status: 0, body: { error: { description: 'Payment provider request failed' } } };
  } finally {
    clearTimeout(timer);
  }
}

let override = null;
let mock = null;
const setTransport = (fn) => { override = fn || null; };
function getTransport() {
  if (override) return override;
  if (process.env.CONNECT_PAYMENTS_TRANSPORT === 'mock' || process.env.NODE_ENV === 'test') return (mock = mock || createMockTransport());
  return fetchTransport;
}

/** Provider name for an org: org setting, else CONNECT_PAYMENTS_PROVIDER, else razorpay when its keys exist, else mock outside production. */
function resolve(name) {
  const wanted = name || process.env.CONNECT_PAYMENTS_PROVIDER || (razorpay.isConfigured() ? 'razorpay' : 'mock');
  const p = PROVIDERS[wanted];
  if (!p) throw fail(400, `Unknown payment provider "${wanted}"`, 'UNKNOWN_PROVIDER');
  if (!p.isConfigured()) throw fail(422, 'Online payments are not switched on yet. Ask an admin to add the payment keys.', 'PAYMENTS_NOT_CONFIGURED');
  return p;
}

/** @returns {Promise<{provider: string, providerRef, paymentUrl, upiIntent, expiresAt}>} */
async function createPaymentLink(providerName, input) {
  const p = resolve(providerName);
  const res = await getTransport()(p.buildCreateRequest(input));
  return { provider: p.name, ...p.parseCreateResponse(res) };
}

module.exports = { PROVIDERS, resolve, createPaymentLink, setTransport, getTransport, createMockTransport, razorpayProvider, mockProvider };
