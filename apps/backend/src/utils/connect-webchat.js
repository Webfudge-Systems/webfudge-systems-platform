'use strict';

/**
 * Connect (C11): website chat widget. Public visitor sessions on a `webchat` channel.
 *  - The widget key (channel.externalId, "wk_…") is the only public identifier; it exposes no org data.
 *  - A visitor token "<conversationId>.<secret>" is opaque, scoped to ONE conversation of ONE channel; only
 *    sha256(secret) is stored (conversation.metadata.webchat.tokenHash).
 *  - Leads go through the G7 pipeline (ingestLead: G4 dedupe, G5 assignment); chat goes through C2 ingestInboundMessage.
 *  - Agent replies are normal queued outbound messages; the webchat "adapter" delivers them over the visitor
 *    stream / poll and marks them delivered.
 */
const crypto = require('node:crypto');
const I = require('./connect-inbox');
const realtime = require('./connect-realtime');
const { normalizePhone, normalizeEmail } = require('./connect-phone');
const { domainOf } = require('./lead-capture/config');
const { hit } = require('./lead-capture/rate-limit');
const { getOrgAccess } = require('./saas-access');

const q = (uid) => strapi.db.query(uid);
const LIMITS = { name: 80, email: 120, phone: 24, body: 2000, url: 500, utm: 120, title: 60, greeting: 300, offline: 300 };
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
const PRIVACY_TEXT = 'We use your details to reply to your enquiry. By continuing you agree to our privacy notice.';
const CONSENT_VERSION = 'webchat-v1';

class WebchatError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// ---- input cleaning (all visitor input is untrusted) -----------------------------------------
// eslint-disable-next-line no-control-regex
const CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const oneLine = (v, max) => String(v ?? '').replace(CTRL, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const multiLine = (v, max) => String(v ?? '').replace(CTRL, '').replace(/\r\n?/g, '\n').trim().slice(0, max);
const httpUrl = (v, max = LIMITS.url) => {
  try {
    const u = new URL(String(v || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString().slice(0, max) : '';
  } catch {
    return '';
  }
};
const httpsUrl = (v) => (httpUrl(v).startsWith('https://') ? httpUrl(v) : '');

// ---- widget config (admin side) -------------------------------------------------------------
const DEFAULT_CONFIG = {
  title: 'Chat with us', greeting: 'Hi! How can we help you today?', offlineMessage: "We're offline right now. Leave a message and we'll get back to you.",
  brandColor: '#f97316', logoUrl: '', allowedDomains: [], whatsappNumber: '', privacyUrl: '',
  hours: { enabled: false, timezone: 'Asia/Kolkata', days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' },
};
const hhmm = (v, d) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v)) ? String(v) : d);

function cleanConfig(input = {}, prev = {}) {
  const b = { ...DEFAULT_CONFIG, ...prev, ...input };
  const h = { ...DEFAULT_CONFIG.hours, ...(prev.hours || {}), ...(input.hours || {}) };
  let tz = String(h.timezone || 'Asia/Kolkata');
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
  } catch {
    tz = 'Asia/Kolkata';
  }
  const domains = (Array.isArray(b.allowedDomains) ? b.allowedDomains : String(b.allowedDomains || '').split(/[\s,]+/))
    .map((d) => domainOf(d)).filter(Boolean);
  const wa = String(b.whatsappNumber || '').replace(/\D/g, '');
  return {
    title: oneLine(b.title, LIMITS.title) || DEFAULT_CONFIG.title,
    greeting: multiLine(b.greeting, LIMITS.greeting) || DEFAULT_CONFIG.greeting,
    offlineMessage: multiLine(b.offlineMessage, LIMITS.offline) || DEFAULT_CONFIG.offlineMessage,
    brandColor: /^#[0-9a-f]{6}$/i.test(String(b.brandColor || '')) ? String(b.brandColor).toLowerCase() : DEFAULT_CONFIG.brandColor,
    logoUrl: httpsUrl(b.logoUrl),
    allowedDomains: [...new Set(domains)].slice(0, 20),
    whatsappNumber: wa.length >= 8 && wa.length <= 15 ? wa : '',
    privacyUrl: httpsUrl(b.privacyUrl),
    hours: {
      enabled: !!h.enabled, timezone: tz,
      days: [...new Set((Array.isArray(h.days) ? h.days : []).map(Number).filter((n) => n >= 0 && n <= 6))],
      start: hhmm(h.start, '09:00'), end: hhmm(h.end, '18:00'),
    },
  };
}

function isOnline(hours, now = new Date()) {
  if (!hours?.enabled) return true;
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: hours.timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
    const get = (t) => parts.find((p) => p.type === t)?.value;
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
    const mins = Number(get('hour')) * 60 + Number(get('minute'));
    const toMin = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
    return hours.days.includes(day) && mins >= toMin(hours.start) && mins < toMin(hours.end);
  } catch {
    return true;
  }
}

const newKey = () => `wk_${crypto.randomBytes(16).toString('hex')}`;

function serializeAdmin(ch) {
  return { id: ch.id, name: ch.name, status: ch.status, widgetKey: ch.externalId, config: cleanConfig(ch.config || {}), createdAt: ch.createdAt, updatedAt: ch.updatedAt };
}

async function listAdmin(orgId) {
  const rows = await q(I.UID.channel).findMany({ where: { organization: orgId, type: 'webchat' }, orderBy: { id: 'asc' } });
  return rows.map(serializeAdmin);
}
async function createAdmin(orgId, b = {}) {
  const name = oneLine(b.name, 80);
  if (!name) throw new WebchatError(400, 'name is required');
  const row = await q(I.UID.channel).create({ data: { name, type: 'webchat', provider: 'none', status: 'active', externalId: newKey(), config: cleanConfig(b.config || {}), organization: orgId } });
  return serializeAdmin(row);
}
async function ownWebchat(orgId, id) {
  const ch = await q(I.UID.channel).findOne({ where: { id, organization: orgId, type: 'webchat' } });
  if (!ch) throw new WebchatError(404, 'Widget not found');
  return ch;
}
async function updateAdmin(orgId, id, b = {}) {
  const ch = await ownWebchat(orgId, id);
  const data = { config: cleanConfig(b.config || {}, ch.config || {}) };
  if (b.name !== undefined) data.name = oneLine(b.name, 80) || ch.name;
  if (b.status !== undefined) {
    if (!['active', 'disabled'].includes(b.status)) throw new WebchatError(400, 'status must be active or disabled');
    data.status = b.status;
  }
  return serializeAdmin(await q(I.UID.channel).update({ where: { id: ch.id }, data }));
}
async function rotateKey(orgId, id) {
  const ch = await ownWebchat(orgId, id);
  return serializeAdmin(await q(I.UID.channel).update({ where: { id: ch.id }, data: { externalId: newKey() } }));
}

// ---- public side ----------------------------------------------------------------------------
const envNum = (n, d) => Number(process.env[n]) || d;
function rate(kind, id, limit, windowMs = 60000) {
  const r = hit(`wc:${kind}:${id}`, limit, windowMs);
  if (!r.allowed) throw Object.assign(new WebchatError(429, 'Too many requests. Please slow down.', 'RATE_LIMITED'), { retryAfterSec: r.retryAfterSec });
}

function originOk(config, origin, referer) {
  const list = config.allowedDomains || [];
  if (!list.length) return true;
  const host = domainOf(origin) || domainOf(referer);
  return !!host && list.some((d) => host === d || host.endsWith(`.${d}`));
}

async function channelByKey(key, { origin, referer, ip } = {}) {
  const k = String(key || '');
  if (!/^wk_[0-9a-f]{32}$/.test(k)) throw new WebchatError(404, 'Chat is not available', 'NOT_FOUND');
  rate('ip', ip || 'unknown', envNum('WEBCHAT_IP_LIMIT_PER_MIN', 60));
  const ch = await q(I.UID.channel).findOne({ where: { externalId: k, type: 'webchat' }, populate: { organization: true } });
  if (!ch || ch.status !== 'active' || !ch.organization) throw new WebchatError(404, 'Chat is not available', 'NOT_FOUND');
  rate('key', k, envNum('WEBCHAT_KEY_LIMIT_PER_MIN', 600));
  const config = cleanConfig(ch.config || {});
  if (!originOk(config, origin, referer)) throw new WebchatError(403, 'Chat is not allowed on this website', 'ORIGIN_NOT_ALLOWED');
  return { ch, config, orgId: ch.organization.id };
}

function publicConfig(ch, config) {
  const online = isOnline(config.hours);
  return {
    key: ch.externalId, title: config.title, greeting: config.greeting, offlineMessage: config.offlineMessage, brandColor: config.brandColor, logoUrl: config.logoUrl,
    online, privacyUrl: config.privacyUrl, privacyText: PRIVACY_TEXT,
    whatsapp: config.whatsappNumber ? { number: config.whatsappNumber, text: 'Hi, I was chatting on your website and would like to continue here.' } : null,
  };
}

const hashSecret = (s) => crypto.createHash('sha256').update(s).digest('hex');

async function startSession({ key, origin, referer, ip, input = {} }) {
  const { ch, config, orgId } = await channelByKey(key, { origin, referer, ip });
  rate('start-ip', `${ch.externalId}:${ip || 'unknown'}`, envNum('WEBCHAT_START_LIMIT_PER_MIN', 5));
  // Honeypot: look like success, store nothing.
  if (String(input.website || input.hp || '').trim()) return { token: `0.${crypto.randomBytes(16).toString('hex')}`, online: true, spam: true };

  const name = oneLine(input.name, LIMITS.name);
  const email = normalizeEmail(oneLine(input.email, LIMITS.email));
  const phone = normalizePhone(oneLine(input.phone, LIMITS.phone));
  if (!name) throw new WebchatError(422, 'Please enter your name', 'NAME_REQUIRED');
  if (input.phone && !phone) throw new WebchatError(422, 'Please enter a valid phone number', 'BAD_PHONE');
  if (input.email && !email) throw new WebchatError(422, 'Please enter a valid email address', 'BAD_EMAIL');
  if (!phone && !email) throw new WebchatError(422, 'Please enter your phone number', 'PHONE_REQUIRED');
  if (input.consent !== true && input.consent !== 'true') throw new WebchatError(422, 'Please accept the privacy notice to start the chat', 'CONSENT_REQUIRED');

  const access = await getOrgAccess(strapi, orgId);
  if ((access?.connect?.access || 'none') !== 'full') throw new WebchatError(402, 'Chat is not available', 'NOT_AVAILABLE');

  const utm = {};
  const rawUtm = input.utm && typeof input.utm === 'object' ? input.utm : {};
  for (const k of UTM_KEYS) if (rawUtm[k]) utm[k] = oneLine(rawUtm[k], LIMITS.utm);
  const page = { pageUrl: httpUrl(input.pageUrl), referrer: httpUrl(input.referrer) };
  const online = isOnline(config.hours);

  // Lead via the G7 pipeline (G4 dedupe + G5 assignment) when the org has Grow; chat still works without it.
  let lead = null;
  if ((access?.crm?.access || 'none') === 'full') {
    try {
      const { ingestLead } = require('./lead-ingest');
      lead = await ingestLead(strapi, {
        orgId, source: 'WEBSITE_CHAT', sourceLabel: 'Website chat', sourceKey: 'webchat',
        lead: { fullName: name, email: email || undefined, phone: phone || undefined, website: page.pageUrl ? new URL(page.pageUrl).origin : undefined },
        sourceDetails: { via: 'webchat', channelId: ch.id, ...utm, ...page },
        ip,
      });
    } catch (e) {
      if (e?.code !== 'NO_CONTACT_INFO') strapi.log.error(`[connect-webchat] lead capture failed: ${e?.stack || e}`);
    }
  }

  const visitorId = `v_${crypto.randomBytes(12).toString('hex')}`;
  const { contact } = await I.matchOrCreateContact({ orgId, channelType: 'webchat', externalContactId: visitorId, profileName: name, email, phone });

  // One live token per conversation: end any earlier tokened session of this contact so a second person
  // typing the same phone number can never read or receive that visitor's chat.
  const open = await q(I.UID.conversation).findMany({ where: { organization: orgId, channel: ch.id, contact: contact.id, status: { $in: ['open', 'pending'] } } });
  for (const c of open) if (c.metadata?.webchat?.tokenHash) await q(I.UID.conversation).update({ where: { id: c.id }, data: { status: 'resolved' } });

  const secret = crypto.randomBytes(24).toString('base64url');
  const now = new Date();
  const conv = await q(I.UID.conversation).create({
    data: {
      organization: orgId, channel: ch.id, contact: contact.id, status: 'open', tags: ['website-chat'], unreadCount: 0, externalContactId: visitorId,
      lastMessageAt: now, lastMessagePreview: 'Website chat started',
      metadata: {
        webchat: {
          tokenHash: hashSecret(secret), visitorId, startedAt: now.toISOString(), online, utm, ...page,
          consent: { given: true, at: now.toISOString(), version: CONSENT_VERSION },
          leadCompanyId: lead?.leadCompanyId ?? null,
        },
      },
    },
  });
  const full = await I.loadConversation(orgId, conv.id);
  require('./workflows').emit(strapi, 'conversation.created', { orgId, eventId: `conversation.created:${conv.id}`, payload: { conversation: { id: conv.id, channel: 'webchat', contactId: contact.id } } }); // P6
  require('./connect-crm-sync').afterMessage({ orgId, conversationId: conv.id, direction: 'inbound' }); // C9: link the captured lead
  realtime.publish(orgId, { type: 'conversation.created', conversation: I.serializeConversation(full) });
  return { token: `${conv.id}.${secret}`, online, leadStatus: lead?.status || null };
}

/** Resolve a visitor token to its conversation + channel. Everything is re-checked on every call. */
async function authVisitor(token, { origin, referer, ip } = {}) {
  const m = /^(\d{1,12})\.([A-Za-z0-9_-]{16,64})$/.exec(String(token || ''));
  if (!m) throw new WebchatError(401, 'Invalid session', 'BAD_TOKEN');
  rate('ip', ip || 'unknown', envNum('WEBCHAT_IP_LIMIT_PER_MIN', 60));
  const conv = await q(I.UID.conversation).findOne({ where: { id: Number(m[1]) }, populate: { channel: { populate: { organization: true } } } });
  const wc = conv?.metadata?.webchat;
  const a = Buffer.from(hashSecret(m[2]));
  const b = Buffer.from(String(wc?.tokenHash || ''));
  if (!conv || !wc || conv.channel?.type !== 'webchat' || a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new WebchatError(401, 'Invalid session', 'BAD_TOKEN');
  const ch = conv.channel;
  if (ch.status !== 'active' || !ch.organization) throw new WebchatError(404, 'Chat is not available', 'NOT_FOUND');
  if (!originOk(cleanConfig(ch.config || {}), origin, referer)) throw new WebchatError(403, 'Chat is not allowed on this website', 'ORIGIN_NOT_ALLOWED');
  return { conv, ch, orgId: ch.organization.id };
}

const visitorMsg = (m) => ({ id: m.id, direction: m.direction, body: m.body, at: m.sentAt || m.createdAt, ...(m.interactive && m.direction === 'outbound' ? { interactive: m.interactive } : {}) }); // C13: quick replies / lists

async function sendVisitorMessage({ token, origin, referer, ip, body, clientId, payload }) {
  const { conv, ch, orgId } = await authVisitor(token, { origin, referer, ip });
  rate('msg', conv.id, envNum('WEBCHAT_MSG_LIMIT_PER_MIN', 20));
  const text = multiLine(body, LIMITS.body);
  if (!text) throw new WebchatError(422, 'Message is empty', 'EMPTY');
  if (String(body).length > LIMITS.body * 2) throw new WebchatError(413, 'Message is too long', 'TOO_LONG');
  if (conv.status === 'resolved') await q(I.UID.conversation).update({ where: { id: conv.id }, data: { status: 'open' } });
  const cid = String(clientId || '').replace(/[^\w-]/g, '').slice(0, 40);
  const replyId = /^[\w:.-]{1,60}$/.test(String(payload || '')) ? String(payload) : ''; // C13: chosen quick-reply option
  const r = await I.ingestInboundMessage({
    org: orgId, channel: ch, externalContactId: conv.metadata.webchat.visitorId,
    message: { type: replyId ? 'interactive' : 'text', body: text, interactive: replyId ? { reply: { id: replyId, title: text } } : undefined, providerMessageId: cid ? `wc:${conv.id}:${cid}` : undefined },
  });
  return { message: visitorMsg(r.message), duplicate: r.duplicate };
}

/** Messages of this conversation after `after`; agent (outbound) messages are marked delivered. */
async function fetchMessages(conv, orgId, after = 0, raw = false) {
  const rows = await q(I.UID.message).findMany({ where: { organization: orgId, conversation: conv.id, id: { $gt: after } }, orderBy: { id: 'asc' }, limit: 100 });
  await deliver(rows.filter((m) => m.direction === 'outbound' && m.status === 'queued'));
  return raw ? rows : rows.map(visitorMsg);
}
async function deliver(rows) {
  for (const m of rows) await q(I.UID.message).update({ where: { id: m.id }, data: { status: 'delivered' } });
}

/** SSE for one visitor: catch-up, then live agent replies from the org realtime bus. Returns a closer. */
async function openStream({ conv, orgId, after = 0, write }) {
  const sent = new Set();
  const push = (m) => {
    if (sent.has(m.id)) return;
    sent.add(m.id);
    write('message', visitorMsg(m));
  };
  const off = realtime.subscribe(orgId, (ev) => {
    if (ev.type !== 'message.created' || ev.conversationId !== conv.id || ev.message?.direction !== 'outbound') return;
    push({ ...ev.message, sentAt: ev.message.sentAt });
    deliver([ev.message]).catch(() => {});
  });
  const rows = await fetchMessages(conv, orgId, after, true);
  rows.filter((m) => m.direction === 'outbound').forEach((m) => push(m));
  return off;
}

module.exports = {
  WebchatError, UTM_KEYS, DEFAULT_CONFIG, cleanConfig, isOnline, originOk, publicConfig, channelByKey, startSession, authVisitor, sendVisitorMessage, fetchMessages, openStream,
  listAdmin, createAdmin, updateAdmin, rotateKey,
};
