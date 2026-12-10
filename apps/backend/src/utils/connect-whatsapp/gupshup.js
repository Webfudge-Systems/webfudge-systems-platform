'use strict';

/**
 * Gupshup WhatsApp adapter (C5): pure request builders, webhook parsing, signature check and the
 * transport. No database access here.
 *
 * Gupshup docs used: session message  POST {base}/wa/api/v1/msg           (form, header `apikey`)
 *                    template message POST {base}/wa/api/v1/template/msg  (form, header `apikey`)
 *                    callbacks v2     {type:'message'|'message-event'|'user-event', payload:{...}}
 *
 * Transport: `GUPSHUP_TRANSPORT=mock` (or NODE_ENV=test) uses the in-process mock, which never touches
 * the network. The real transport is plain fetch with a timeout. Credentials are never logged.
 */
const crypto = require('node:crypto');

const DEFAULT_BASE = 'https://api.gupshup.io';
const KINDS = { image: 'image', video: 'video', audio: 'audio', document: 'file', file: 'file', sticker: 'sticker' };

const fail = (status, message, code, extra = {}) => Object.assign(new Error(message), { status, code, ...extra });

// ---- credentials ------------------------------------------------------------------------
/** Channel credentials win; env only fills the API key / base URL gaps (shared platform account). */
function resolveCredentials(creds = {}) {
  return {
    apiKey: creds.apiKey || process.env.GUPSHUP_API_KEY || '',
    appName: creds.appName || process.env.GUPSHUP_APP_NAME || '',
    sourceNumber: String(creds.sourceNumber || process.env.GUPSHUP_SOURCE_NUMBER || '').replace(/\D/g, ''),
    webhookSecret: creds.webhookSecret || '',
    signatureSecret: creds.signatureSecret || '',
    baseUrl: (creds.baseUrl || process.env.GUPSHUP_API_BASE || DEFAULT_BASE).replace(/\/+$/, ''),
  };
}

// ---- outbound request builders -----------------------------------------------------------
const digits = (phone) => String(phone || '').replace(/\D/g, '');

function mediaPayload(media = {}, body) {
  const kind = KINDS[String(media.kind || 'image').toLowerCase()];
  if (!kind) throw fail(400, `Unsupported media kind "${media.kind}"`, 'BAD_MEDIA');
  const url = String(media.url || '');
  if (!/^https:\/\//i.test(url)) throw fail(400, 'media.url must be a public https URL', 'BAD_MEDIA');
  const caption = media.caption ?? body ?? undefined;
  if (kind === 'image') return { type: 'image', originalUrl: url, previewUrl: media.previewUrl || url, ...(caption ? { caption } : {}) };
  if (kind === 'video') return { type: 'video', url, ...(caption ? { caption } : {}) };
  if (kind === 'audio') return { type: 'audio', url };
  if (kind === 'sticker') return { type: 'sticker', url };
  return { type: 'file', url, filename: media.filename || 'file', ...(caption ? { caption } : {}) };
}

/** @returns {{method, url, headers, form}} ready for a transport. Throws 400 for unsendable input. */
function buildSendRequest({ creds, destination, message }) {
  const c = resolveCredentials(creds);
  if (!c.apiKey) throw fail(400, 'Gupshup API key is not configured', 'NOT_CONFIGURED');
  if (!c.sourceNumber) throw fail(400, 'Gupshup source number is not configured', 'NOT_CONFIGURED');
  const to = digits(destination);
  if (to.length < 8) throw fail(400, 'Invalid recipient number', 'BAD_RECIPIENT');
  const base = { source: c.sourceNumber, destination: to, ...(c.appName ? { 'src.name': c.appName } : {}) };
  const headers = { apikey: c.apiKey, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' };

  if (message.type === 'template') {
    const t = message.template || {};
    if (!t.id) throw fail(400, 'template.id (the approved Gupshup template id) is required', 'TEMPLATE_ID_REQUIRED');
    const params = Array.isArray(t.params) ? t.params.map((p) => String(p ?? '')) : [];
    const form = { ...base, channel: 'whatsapp', template: JSON.stringify({ id: String(t.id), params }) };
    if (message.media?.url) form.message = JSON.stringify(mediaPayload(message.media)); // media header
    return { method: 'POST', url: `${c.baseUrl}/wa/api/v1/template/msg`, headers, form };
  }
  let payload;
  if (message.type === 'media') payload = mediaPayload(message.media, message.body);
  else if (message.type === 'interactive') payload = interactivePayload(message.interactive, message.body);
  else {
    if (!String(message.body || '').trim()) throw fail(400, 'body is required', 'EMPTY_BODY');
    payload = { type: 'text', text: String(message.body) };
  }
  return { method: 'POST', url: `${c.baseUrl}/wa/api/v1/msg`, headers, form: { ...base, channel: 'whatsapp', message: JSON.stringify(payload) } };
}

function interactivePayload(i = {}, body) {
  const title = String(i.title || body || '').slice(0, 1024);
  if (i.kind === 'buttons' && Array.isArray(i.buttons) && i.buttons.length) {
    return { type: 'quick_reply', content: { type: 'text', text: title }, options: i.buttons.slice(0, 3).map((b) => ({ type: 'text', title: String(b.title || b).slice(0, 20), postbackText: String(b.id || b.title || b) })) };
  }
  if (i.kind === 'list' && Array.isArray(i.sections)) {
    return { type: 'list', title: String(i.header || title).slice(0, 60), body: title, globalButtons: [{ type: 'text', title: String(i.button || 'Options').slice(0, 20) }], items: i.sections };
  }
  // C16 commerce. Payment requests and products without a Meta catalog id go out as plain text (the body already carries the link / list).
  if (i.kind === 'payment_request' || ((i.kind === 'product' || i.kind === 'product_list') && !i.catalogId)) {
    if (!String(body || '').trim()) throw fail(400, 'body is required', 'EMPTY_BODY');
    return { type: 'text', text: String(body) };
  }
  // NOTE: product shapes written from Gupshup's public docs, mock-tested only; verify against a real account before launch.
  if (i.kind === 'product' && i.catalogId) return { type: 'single_product', catalogId: String(i.catalogId), productRetailerId: String(i.retailerId), body: title, ...(i.footer ? { footer: String(i.footer).slice(0, 60) } : {}) };
  if (i.kind === 'product_list' && i.catalogId && Array.isArray(i.sections)) {
    return { type: 'product_list', catalogId: String(i.catalogId), header: String(i.header || 'Products').slice(0, 60), body: title, sections: i.sections.slice(0, 10).map((s) => ({ title: String(s.title || 'Products').slice(0, 24), productItems: (s.retailerIds || []).slice(0, 30).map((id) => ({ productRetailerId: String(id) })) })) };
  }
  throw fail(400, 'Unsupported interactive message', 'BAD_INTERACTIVE');
}

/** @returns {{providerMessageId: string}}; throws an error carrying `.transient` (retry) or a 4xx `.status`. */
function parseSendResponse(res) {
  const body = res?.body || {};
  const id = body.messageId || body.id;
  if (res?.status >= 200 && res.status < 300 && body.status !== 'error' && id) return { providerMessageId: String(id) };
  const message = String(body.message || body.error || `Gupshup send failed (${res?.status ?? 'no response'})`).slice(0, 300);
  const transient = !res || res.status === 429 || res.status >= 500 || res.status === 0;
  throw fail(res?.status || 502, message, 'PROVIDER_ERROR', { transient });
}

// ---- templates (C7) ----------------------------------------------------------------------
// Self-serve template API: POST {base}/sm/api/v1/template/add/{appName}, GET {base}/sm/api/v1/template/list/{appName}.
// NOTE: written from Gupshup's public docs and exercised only against the mock transport; verify against a real account before launch.
const TPL_STATUS = { APPROVED: 'approved', REJECTED: 'rejected', PENDING: 'pending', SUBMITTED: 'pending', CREATED: 'pending', PENDING_REVIEW: 'pending', IN_APPEAL: 'pending', PAUSED: 'paused', FLAGGED: 'paused', DISABLED: 'disabled' };
const mapTemplateStatus = (s) => TPL_STATUS[String(s || '').toUpperCase().replace(/[\s-]/g, '_')] || 'pending';
const TPL_TYPE = { none: 'TEXT', text: 'TEXT', image: 'IMAGE', video: 'VIDEO', document: 'DOCUMENT' };

const fillExample = (text, examples = []) => String(text || '').replace(/\{\{(\d+)\}\}/g, (_, n) => String(examples[Number(n) - 1] ?? ''));

function buildTemplateCreateRequest({ creds, template }) {
  const c = resolveCredentials(creds);
  if (!c.apiKey) throw fail(400, 'Gupshup API key is not configured', 'NOT_CONFIGURED');
  if (!c.appName) throw fail(400, 'Gupshup app name is not configured', 'NOT_CONFIGURED');
  const h = template.header && template.header.type !== 'none' ? template.header : null;
  const ex = template.examples || {};
  const form = {
    elementName: template.name, languageCode: template.language, category: String(template.category).toUpperCase(), vertical: template.name,
    templateType: TPL_TYPE[h?.type || 'none'], content: template.body, example: fillExample(template.body, ex.body), enableSample: 'true', allowTemplateCategoryChange: 'false',
  };
  if (h?.type === 'text') { form.header = h.text; form.exampleHeader = fillExample(h.text, ex.header); }
  if (h && h.type !== 'text' && h.mediaUrl) form.exampleMedia = h.mediaUrl;
  if (template.footer) form.footer = template.footer;
  if (Array.isArray(template.buttons) && template.buttons.length) {
    form.buttons = JSON.stringify(template.buttons.map((b) => (b.type === 'url' ? { type: 'URL', text: b.text, url: b.url } : b.type === 'call' ? { type: 'PHONE_NUMBER', text: b.text, phone_number: b.phone } : { type: 'QUICK_REPLY', text: b.text })));
  }
  return { method: 'POST', url: `${c.baseUrl}/sm/api/v1/template/add/${encodeURIComponent(c.appName)}`, headers: { apikey: c.apiKey, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, form };
}

function buildTemplateListRequest({ creds }) {
  const c = resolveCredentials(creds);
  if (!c.apiKey) throw fail(400, 'Gupshup API key is not configured', 'NOT_CONFIGURED');
  if (!c.appName) throw fail(400, 'Gupshup app name is not configured', 'NOT_CONFIGURED');
  return { method: 'GET', url: `${c.baseUrl}/sm/api/v1/template/list/${encodeURIComponent(c.appName)}`, headers: { apikey: c.apiKey, Accept: 'application/json' }, form: null };
}

const templateFailure = (res, fallback) => {
  const body = res?.body || {};
  const transient = !res || res.status === 429 || res.status >= 500 || res.status === 0;
  return fail(res?.status && res.status >= 400 ? res.status : 502, String(body.message || body.error || fallback).slice(0, 300), 'PROVIDER_ERROR', { transient });
};

/** @returns {{providerTemplateId: string, status: string}} */
function parseTemplateCreate(res) {
  const t = res?.body?.template;
  if (res?.status >= 200 && res.status < 300 && res.body?.status === 'success' && t?.id) return { providerTemplateId: String(t.id), status: mapTemplateStatus(t.status) };
  throw templateFailure(res, `Gupshup template submit failed (${res?.status ?? 'no response'})`);
}

/** @returns {Array<{providerTemplateId, name, language, category, status, reason, body}>} */
function parseTemplateList(res) {
  if (!(res?.status >= 200 && res.status < 300) || !Array.isArray(res.body?.templates)) throw templateFailure(res, `Gupshup template list failed (${res?.status ?? 'no response'})`);
  return res.body.templates.map((t) => ({
    providerTemplateId: String(t.id), name: t.elementName, language: t.languageCode || 'en', category: String(t.category || '').toLowerCase(),
    status: mapTemplateStatus(t.status), reason: t.reason || null, body: t.data || '',
  }));
}

/** Template status callback: {type:'template-event', payload:{id, status, reason}} */
function parseTemplateEvent(body) {
  const p = body?.payload || {};
  if (!p.id || !p.status) return { kind: 'ignored', reason: 'incomplete template event' };
  return { kind: 'template', providerTemplateId: String(p.id), status: mapTemplateStatus(p.status), reason: p.reason || p.rejectedReason || null };
}

// ---- inbound parsing ---------------------------------------------------------------------
const STATUS_MAP = { enqueued: 'queued', sent: 'sent', delivered: 'delivered', read: 'read', failed: 'failed' };

function mapInbound(p = {}) {
  const t = String(p.type || 'text');
  const inner = p.payload || {};
  if (t === 'text') return { type: 'text', body: String(inner.text ?? '') };
  if (['image', 'video', 'audio', 'file', 'sticker', 'voice'].includes(t)) {
    const kind = t === 'file' ? 'document' : t === 'voice' ? 'audio' : t;
    const caption = inner.caption || null;
    return { type: 'media', body: caption, media: { kind, url: inner.url || inner.urlExpiry || null, mimeType: inner.contentType || null, filename: inner.name || null, caption, voice: t === 'voice' || inner.voice === true || undefined, source: 'gupshup' } };
  }
  if (t === 'location') {
    const lat = Number(inner.latitude);
    const lng = Number(inner.longitude);
    return { type: 'interactive', body: `Location: ${lat},${lng}`, interactive: { kind: 'location', latitude: lat, longitude: lng, name: inner.name || null, address: inner.address || null } };
  }
  if (t === 'button_reply' || t === 'list_reply' || t === 'quick_reply') {
    const title = inner.title || inner.text || inner.postbackText || '';
    return { type: 'interactive', body: String(title), interactive: { kind: t === 'list_reply' ? 'list_reply' : 'button_reply', id: inner.id ?? inner.postbackText ?? null, title: String(title) } };
  }
  if (t === 'contact') return { type: 'interactive', body: '[Contact shared]', interactive: { kind: 'contacts', contacts: inner.contacts || null } };
  if (t === 'order') return { type: 'interactive', body: '[Order]', interactive: { kind: 'order', order: inner } };
  return { type: 'text', body: '[Unsupported message]' };
}

/**
 * Normalises one Gupshup v2 callback.
 * @returns {{kind:'message', providerMessageId, from, profileName, message, sentAt}
 *   | {kind:'status', providerMessageId, altIds, status, errorMessage, at}
 *   | {kind:'ignored', reason}}
 */
function parseWebhook(body) {
  if (!body || typeof body !== 'object') return { kind: 'ignored', reason: 'empty' };
  const p = body.payload || {};
  if (body.type === 'message') {
    const from = digits(p.source || p.sender?.phone);
    if (!from || !p.id) return { kind: 'ignored', reason: 'incomplete message' };
    const ts = Number(body.timestamp || p.timestamp);
    return { kind: 'message', providerMessageId: String(p.id), from, profileName: p.sender?.name || null, message: mapInbound(p), referral: require('../connect-ctwa').fromGupshup(body), // C17 CTWA ad referral
      sentAt: ts ? new Date(ts < 1e12 ? ts * 1000 : ts) : new Date() };
  }
  if (body.type === 'message-event') {
    const status = STATUS_MAP[String(p.type || '').toLowerCase()];
    if (!status || !p.id) return { kind: 'ignored', reason: 'unknown event' };
    const inner = p.payload || {};
    const ts = Number(inner.ts);
    return {
      kind: 'status', providerMessageId: String(p.id), altIds: [p.gsId, inner.whatsappMessageId].filter(Boolean).map(String), status,
      errorMessage: status === 'failed' ? String(inner.reason || inner.message || `Delivery failed${inner.code ? ` (code ${inner.code})` : ''}`).slice(0, 300) : null,
      at: ts ? new Date(ts < 1e12 ? ts * 1000 : ts) : new Date(),
    };
  }
  if (body.type === 'template-event') return parseTemplateEvent(body);
  return { kind: 'ignored', reason: body.type || 'unknown' };
}

// ---- webhook verification ----------------------------------------------------------------
const safeEq = (a, b) => {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
};

/** URL secret is mandatory; when the channel also stores a signatureSecret the HMAC-SHA256 (hex) of the raw body must match too. */
function verifyWebhook({ creds, urlSecret, rawBody, signature, urlOnly = false }) {
  const c = resolveCredentials(creds);
  if (!c.webhookSecret || !safeEq(urlSecret, c.webhookSecret)) return false;
  if (c.signatureSecret && !urlOnly) {
    if (!rawBody || !signature) return false;
    const expected = crypto.createHmac('sha256', c.signatureSecret).update(rawBody).digest('hex');
    return safeEq(String(signature).replace(/^sha256=/i, '').toLowerCase(), expected);
  }
  return true;
}

// ---- credential validation (C4) ---------------------------------------------------------
/** Read-only request that proves apiKey + appName work: Gupshup's template list for the app. */
function buildValidateRequest({ creds }) {
  const c = resolveCredentials(creds);
  if (!c.apiKey) throw fail(400, 'Gupshup API key is required', 'NOT_CONFIGURED');
  if (!c.appName) throw fail(400, 'Gupshup app name is required', 'NOT_CONFIGURED');
  if (c.sourceNumber.length < 8) throw fail(400, 'WhatsApp business number is required (digits with country code)', 'NOT_CONFIGURED');
  return { method: 'GET', url: `${c.baseUrl}/wa/api/v1/template/list/${encodeURIComponent(c.appName)}`, headers: { apikey: c.apiKey, Accept: 'application/json' }, form: {} };
}

/** @returns {{ok: true, templates: number|null}}; throws `.code` INVALID_CREDENTIALS (401/403), APP_NOT_FOUND (404) or PROVIDER_UNAVAILABLE (transient). */
function parseValidateResponse(res) {
  const status = res?.status ?? 0;
  const body = res?.body || {};
  if (status >= 200 && status < 300 && body.status !== 'error') return { ok: true, templates: Array.isArray(body.templates) ? body.templates.length : null };
  if (status === 401 || status === 403) throw fail(422, 'Gupshup rejected the API key. Check it and try again.', 'INVALID_CREDENTIALS');
  if (status === 404) throw fail(422, 'Gupshup could not find an app with this name.', 'APP_NOT_FOUND');
  if (!status || status === 429 || status >= 500) throw fail(503, 'Gupshup is not reachable right now. Try again in a minute.', 'PROVIDER_UNAVAILABLE', { transient: true });
  throw fail(422, String(body.message || body.error || `Gupshup refused the credentials (${status})`).slice(0, 200), 'INVALID_CREDENTIALS');
}

async function validateCredentials(creds) {
  return parseValidateResponse(await getTransport()(buildValidateRequest({ creds })));
}

// ---- transports --------------------------------------------------------------------------
function createMockTransport() {
  const calls = [];
  const templates = new Map(); // C7: in-memory "Gupshup account" templates
  let n = 0;
  const transport = async (req) => {
    calls.push({ ...req, headers: { ...req.headers, apikey: '[redacted]' } });
    n += 1;
    if (req.url.includes('/template/add/')) {
      const id = `mock-tpl-${n}`;
      templates.set(id, { id, elementName: req.form.elementName, languageCode: req.form.languageCode, category: req.form.category, status: 'PENDING', data: req.form.content, reason: null });
      return { status: 200, body: { status: 'success', template: { id, status: 'PENDING', elementName: req.form.elementName } } };
    }
    if (req.url.includes('/template/list/')) return { status: 200, body: { status: 'success', templates: [...templates.values()] } };
    return { status: 200, body: { status: 'submitted', messageId: `mock-gs-${Date.now().toString(36)}-${n}` } };
  };
  transport.calls = calls;
  transport.templates = templates;
  /** Test/dev helper: what Meta would decide. */
  transport.setTemplateStatus = (id, status, reason = null) => { const t = templates.get(id); if (t) Object.assign(t, { status, reason }); };
  return transport;
}

async function fetchTransport(req) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), Number(process.env.GUPSHUP_TIMEOUT_MS) || 15000);
  try {
    const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.method === 'GET' || !req.form ? undefined : new URLSearchParams(req.form).toString(), signal: ctl.signal });
    let body = null;
    try { body = await res.json(); } catch { /* non-json */ }
    return { status: res.status, body };
  } catch (e) {
    return { status: 0, body: { message: e?.name === 'AbortError' ? 'Gupshup request timed out' : 'Gupshup request failed' } };
  } finally {
    clearTimeout(timer);
  }
}

let override = null;
let mock = null;
/** Tests inject their own transport; pass null to reset. */
const setTransport = (fn) => { override = fn || null; };
function getTransport() {
  if (override) return override;
  if (process.env.GUPSHUP_TRANSPORT === 'mock' || process.env.NODE_ENV === 'test') return (mock = mock || createMockTransport());
  return fetchTransport;
}

module.exports = { buildTemplateCreateRequest, buildTemplateListRequest, parseTemplateCreate, parseTemplateList, parseTemplateEvent, mapTemplateStatus, buildValidateRequest, parseValidateResponse, validateCredentials, resolveCredentials, buildSendRequest, parseSendResponse, parseWebhook, verifyWebhook, setTransport, getTransport, createMockTransport, mapInbound, digits };
