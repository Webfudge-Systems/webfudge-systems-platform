'use strict';

/**
 * Provider adapters (Gmail API, Microsoft Graph). Each adapter is a small object:
 *   authUrl({ state })                              → URL the user is sent to
 *   exchangeCode({ code })                          → { accessToken, refreshToken, expiresAt, email }
 *   refresh({ refreshToken })                       → { accessToken, refreshToken?, expiresAt }
 *   listNew({ accessToken, accountEmail, cursor })  → { messages: [NormalizedMessage], cursor }
 *   send({ accessToken, accountEmail, fromName, to, cc, subject, text, html, inReplyTo, threadId })
 *                                                   → { providerMessageId, rfcMessageId, threadId }
 * NormalizedMessage = { providerMessageId, rfcMessageId, threadId, from, to[], cc[], subject, snippet, sentAt(ISO) }
 *
 * `getAdapter` is the only place the rest of the code reaches a provider, so tests swap in a mock
 * with `setAdapter` and nothing ever calls Google or Microsoft from a test run.
 */
const crypto = require('node:crypto');
const { emailConfig } = require('./config');
const { buildMime } = require('./mime');

class ProviderError extends Error {
  constructor(message, { status, code, authError = false } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.code = code;
    /** true = the saved login no longer works; the user must reconnect. */
    this.authError = authError;
  }
}

const OVERLAP_SECONDS = 120;
const MAX_PER_SYNC = 100;

function form(obj) {
  return new URLSearchParams(Object.entries(obj).filter(([, v]) => v != null)).toString();
}

async function call(fetchImpl, url, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetchImpl(url, { method, headers, body });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) { json = null; }
  if (!res.ok) {
    const msg = json?.error?.message || json?.error_description || (typeof json?.error === 'string' ? json.error : '') || `HTTP ${res.status}`;
    const authError = res.status === 401 || json?.error === 'invalid_grant' || json?.error?.code === 'InvalidAuthenticationToken';
    throw new ProviderError(msg, { status: res.status, code: json?.error?.code || json?.error, authError });
  }
  return json;
}

/** C12: text of a Gmail `format=full` payload (first text/plain part; HTML stripped as a fallback). */
function gmailBodyText(payload) {
  const dec = (d) => Buffer.from(String(d || ''), 'base64url').toString('utf8');
  let html = '';
  const walk = (p) => {
    if (!p) return '';
    if (p.mimeType === 'text/plain' && p.body?.data) return dec(p.body.data);
    if (p.mimeType === 'text/html' && p.body?.data) html = html || dec(p.body.data);
    for (const c of p.parts || []) { const t = walk(c); if (t) return t; }
    return '';
  };
  const text = walk(payload) || (payload?.body?.data && !payload.parts ? dec(payload.body.data) : '');
  return text || html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/p>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
}

const bearer = (t) => ({ Authorization: `Bearer ${t}` });
const expiresAtFrom = (sec, now) => new Date(now() + (Number(sec) || 3600) * 1000).toISOString();

/** "Name <a@b.co>, c@d.co" → ["a@b.co", "c@d.co"] */
function parseAddresses(header) {
  const out = [];
  for (const m of String(header || '').matchAll(/[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) out.push(m[0].toLowerCase());
  return [...new Set(out)];
}

// ─── Gmail ───────────────────────────────────────────────────────────────────

function gmailAdapter({ fetchImpl = globalThis.fetch, cfg = emailConfig(), now = Date.now } = {}) {
  const g = cfg.google;
  const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send'];
  const token = (extra) =>
    call(fetchImpl, 'https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ client_id: g.clientId, client_secret: g.clientSecret, ...extra }),
    });
  return {
    provider: 'google',
    authUrl({ state }) {
      const q = form({
        client_id: g.clientId,
        redirect_uri: cfg.redirectUri('google'),
        response_type: 'code',
        scope: SCOPES.join(' '),
        access_type: 'offline',
        prompt: 'consent',
        include_granted_scopes: 'true',
        state,
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
    },
    async exchangeCode({ code }) {
      const t = await token({ code, grant_type: 'authorization_code', redirect_uri: cfg.redirectUri('google') });
      const me = await call(fetchImpl, 'https://openidconnect.googleapis.com/v1/userinfo', { headers: bearer(t.access_token) });
      return { accessToken: t.access_token, refreshToken: t.refresh_token || null, expiresAt: expiresAtFrom(t.expires_in, now), email: String(me.email || '').toLowerCase() };
    },
    async refresh({ refreshToken }) {
      const t = await token({ refresh_token: refreshToken, grant_type: 'refresh_token' });
      return { accessToken: t.access_token, refreshToken: t.refresh_token || refreshToken, expiresAt: expiresAtFrom(t.expires_in, now) };
    },
    async listNew({ accessToken, cursor, withBody = false }) {
      const since = cursor ? Math.max(0, Number(cursor) - OVERLAP_SECONDS) : Math.floor(now() / 1000) - 3 * 86400;
      const startedAt = Math.floor(now() / 1000);
      const list = await call(fetchImpl, `https://gmail.googleapis.com/gmail/v1/users/me/messages?${form({ maxResults: MAX_PER_SYNC, q: `after:${since} -in:drafts -in:spam -in:trash` })}`, { headers: bearer(accessToken) });
      const messages = [];
      for (const ref of list?.messages || []) {
        const m = await call(
          fetchImpl,
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=${withBody ? 'full' : 'metadata'}&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Message-ID${withBody ? '&metadataHeaders=In-Reply-To&metadataHeaders=References&metadataHeaders=Auto-Submitted&metadataHeaders=Precedence' : ''}`,
          { headers: bearer(accessToken) }
        );
        const h = Object.fromEntries((m.payload?.headers || []).map((x) => [x.name.toLowerCase(), x.value]));
        messages.push({
          providerMessageId: m.id,
          rfcMessageId: h['message-id'] || null,
          threadId: m.threadId || null,
          from: parseAddresses(h.from)[0] || null,
          to: parseAddresses(h.to),
          cc: parseAddresses(h.cc),
          subject: h.subject || '',
          snippet: m.snippet || '',
          sentAt: new Date(Number(m.internalDate) || now()).toISOString(),
          ...(withBody ? { bodyText: gmailBodyText(m.payload), inReplyTo: h['in-reply-to'] || null, references: h.references || null, auto: Boolean((h['auto-submitted'] && h['auto-submitted'] !== 'no') || /bulk|list|junk/i.test(h.precedence || '')) } : {}),
        });
      }
      return { messages, cursor: String(startedAt) };
    },
    async send({ accessToken, accountEmail, fromName, to, cc = [], subject, text, html, inReplyTo, references, threadId }) {
      const rfcMessageId = `<${crypto.randomUUID()}@${accountEmail.split('@')[1] || 'mail.local'}>`;
      const from = fromName ? `"${String(fromName).replace(/["\\]/g, '')}" <${accountEmail}>` : accountEmail;
      const raw = Buffer.from(buildMime({ from, to, cc, subject, text, html, messageId: rfcMessageId, inReplyTo, references: references || inReplyTo })).toString('base64url');
      const r = await call(fetchImpl, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: { ...bearer(accessToken), 'Content-Type': 'application/json' },
        body: JSON.stringify(threadId ? { raw, threadId } : { raw }),
      });
      return { providerMessageId: r.id, rfcMessageId, threadId: r.threadId || threadId || null };
    },
  };
}

// ─── Outlook / Microsoft Graph ───────────────────────────────────────────────

function outlookAdapter({ fetchImpl = globalThis.fetch, cfg = emailConfig(), now = Date.now } = {}) {
  const ms = cfg.microsoft;
  const base = `https://login.microsoftonline.com/${encodeURIComponent(ms.tenant)}/oauth2/v2.0`;
  const SCOPES = ['offline_access', 'User.Read', 'Mail.Read', 'Mail.Send'];
  const GRAPH = 'https://graph.microsoft.com/v1.0';
  const token = (extra) =>
    call(fetchImpl, `${base}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ client_id: ms.clientId, client_secret: ms.clientSecret, scope: SCOPES.join(' '), ...extra }),
    });
  const addr = (r) => String(r?.emailAddress?.address || '').toLowerCase();
  return {
    provider: 'microsoft',
    authUrl({ state }) {
      const q = form({ client_id: ms.clientId, response_type: 'code', redirect_uri: cfg.redirectUri('microsoft'), response_mode: 'query', scope: SCOPES.join(' '), prompt: 'select_account', state });
      return `${base}/authorize?${q}`;
    },
    async exchangeCode({ code }) {
      const t = await token({ code, grant_type: 'authorization_code', redirect_uri: cfg.redirectUri('microsoft') });
      const me = await call(fetchImpl, `${GRAPH}/me?$select=mail,userPrincipalName`, { headers: bearer(t.access_token) });
      return { accessToken: t.access_token, refreshToken: t.refresh_token || null, expiresAt: expiresAtFrom(t.expires_in, now), email: String(me.mail || me.userPrincipalName || '').toLowerCase() };
    },
    async refresh({ refreshToken }) {
      const t = await token({ refresh_token: refreshToken, grant_type: 'refresh_token' });
      return { accessToken: t.access_token, refreshToken: t.refresh_token || refreshToken, expiresAt: expiresAtFrom(t.expires_in, now) };
    },
    async listNew({ accessToken, cursor, withBody = false }) {
      const since = cursor ? new Date(new Date(cursor).getTime() - OVERLAP_SECONDS * 1000) : new Date(now() - 3 * 86400 * 1000);
      const startedAt = new Date(now()).toISOString();
      const url =
        `${GRAPH}/me/messages?$top=${MAX_PER_SYNC}&$orderby=receivedDateTime asc` +
        `&$filter=${encodeURIComponent(`receivedDateTime ge ${since.toISOString()} and isDraft eq false`)}` +
        `&$select=id,conversationId,internetMessageId,subject,bodyPreview,from,toRecipients,ccRecipients,receivedDateTime,sentDateTime${withBody ? ',body,internetMessageHeaders' : ''}`;
      const r = await call(fetchImpl, url, { headers: { ...bearer(accessToken), ...(withBody ? { Prefer: 'outlook.body-content-type="text"' } : {}) } });
      const hdr = (m, n) => (m.internetMessageHeaders || []).find((x) => String(x.name).toLowerCase() === n)?.value || null;
      const messages = (r?.value || []).map((m) => ({
        providerMessageId: m.id,
        rfcMessageId: m.internetMessageId || null,
        threadId: m.conversationId || null,
        from: addr(m.from) || null,
        to: (m.toRecipients || []).map(addr).filter(Boolean),
        cc: (m.ccRecipients || []).map(addr).filter(Boolean),
        subject: m.subject || '',
        snippet: m.bodyPreview || '',
        sentAt: m.sentDateTime || m.receivedDateTime || startedAt,
        ...(withBody ? { bodyText: m.body?.content || '', inReplyTo: hdr(m, 'in-reply-to'), references: hdr(m, 'references'), auto: Boolean((hdr(m, 'auto-submitted') && hdr(m, 'auto-submitted') !== 'no') || /bulk|list|junk/i.test(hdr(m, 'precedence') || '')) } : {}),
      }));
      return { messages, cursor: startedAt };
    },
    async send({ accessToken, to, cc = [], subject, html }) {
      const rcpt = (a) => ({ emailAddress: { address: a } });
      // Create a draft first: it returns the internetMessageId we dedupe against when sync later sees the Sent Items copy.
      const draft = await call(fetchImpl, `${GRAPH}/me/messages`, {
        method: 'POST',
        headers: { ...bearer(accessToken), 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, body: { contentType: 'HTML', content: html }, toRecipients: to.map(rcpt), ccRecipients: cc.map(rcpt) }),
      });
      await call(fetchImpl, `${GRAPH}/me/messages/${encodeURIComponent(draft.id)}/send`, { method: 'POST', headers: { ...bearer(accessToken), 'Content-Length': '0' } });
      return { providerMessageId: draft.id, rfcMessageId: draft.internetMessageId || null, threadId: draft.conversationId || null };
    },
  };
}

// ─── Registry ────────────────────────────────────────────────────────────────

const overrides = new Map();
/** Test hook: setAdapter('google', mock) / setAdapter('google', null) to clear. */
function setAdapter(provider, adapter) {
  if (adapter) overrides.set(provider, adapter);
  else overrides.delete(provider);
}

function getAdapter(provider) {
  if (overrides.has(provider)) return overrides.get(provider);
  if (provider === 'google') return gmailAdapter();
  if (provider === 'microsoft') return outlookAdapter();
  throw new Error(`Unknown email provider: ${provider}`);
}

module.exports = { ProviderError, gmailAdapter, outlookAdapter, getAdapter, setAdapter, parseAddresses, call, form, bearer, expiresAtFrom }; // call/form/bearer/expiresAtFrom shared with calendar-sync (G9)
