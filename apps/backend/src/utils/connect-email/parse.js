'use strict';

/** Connect (C12): pure e-mail helpers (no I/O): Message-ID / References handling, subjects, quoted-text trimming, inbound payload mapping. */

/** "<abc@x.com>" -> "abc@x.com" (null when empty). */
const normalizeMessageId = (v) => {
  const s = String(v ?? '').trim().replace(/^<|>$/g, '').trim();
  return s || null;
};

/** In-Reply-To + References headers -> ordered, de-duplicated ids (nearest ancestor first). */
function referenceIds(inReplyTo, references) {
  const ids = [];
  const add = (v) => { const id = normalizeMessageId(v); if (id && !ids.includes(id)) ids.push(id); };
  String(inReplyTo || '').split(/\s+/).filter(Boolean).forEach(add);
  const refs = Array.isArray(references) ? references : String(references || '').match(/<[^>]+>|\S+/g) || [];
  refs.slice().reverse().forEach(add);
  return ids;
}

const SUBJECT_PREFIX = /^\s*((re|fw|fwd|aw|sv|antw|ref)\s*(\[\d+\])?\s*:\s*)+/i;
/** "RE: Fwd: Order 12" -> "order 12" (comparison key for threading). */
const subjectKey = (s) => String(s || '').replace(SUBJECT_PREFIX, '').replace(/\s+/g, ' ').trim().toLowerCase();
const cleanSubject = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
const replySubject = (s) => {
  const base = cleanSubject(s);
  return /^\s*re\s*:/i.test(base) ? base : `Re: ${base || '(no subject)'}`;
};

const ADDRESS = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const addressesOf = (v) => {
  const list = Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : x?.email || x?.address || '')).join(',') : String(v || '');
  return [...new Set((list.match(ADDRESS) || []).map((a) => a.toLowerCase()))];
};
/** "Asha Rao <asha@x.com>" -> "Asha Rao" (null when there is no display name). */
const displayNameOf = (v) => {
  const s = typeof v === 'object' && v ? v.name || '' : String(v || '').split('<')[0];
  const n = s.replace(/["']/g, '').trim();
  return n && !n.includes('@') ? n.slice(0, 120) : null;
};

const stripHtml = (h) =>
  String(h || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n').trim();

/** Drops the quoted history ("On ... wrote:", "-----Original Message-----", "> ..." blocks, "From:" headers). Keeps the original when nothing would be left. */
function stripQuoted(text) {
  const src = String(text || '').replace(/\r\n/g, '\n');
  const lines = src.split('\n');
  let cut = lines.length;
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i].trim();
    if (/^on .{5,200} wrote:?$/i.test(l) || (/^on .{5,200}$/i.test(l) && /wrote:?$/i.test((lines[i + 1] || '').trim()))
      || /^-{2,}\s*(original message|forwarded message)\s*-{2,}$/i.test(l) || /^_{5,}$/.test(l)
      || (/^from:\s/i.test(l) && /^(sent|date):\s/i.test((lines[i + 1] || '').trim()))
      || (l.startsWith('>') && lines.slice(i).every((x) => !x.trim() || x.trim().startsWith('>')))) {
      cut = i;
      break;
    }
  }
  const out = lines.slice(0, cut).join('\n').trim();
  return out || src.trim();
}

/**
 * Generic inbound payload (forwarding address / inbound-parse service) -> one message.
 * Accepts the common field spellings: from|sender, to|recipient, subject, text|body|plain, html, messageId|message_id|'Message-ID',
 * inReplyTo|in_reply_to, references, headers{}, date|timestamp.
 */
function mapInbound(p = {}) {
  const h = {};
  for (const [k, v] of Object.entries(p.headers && typeof p.headers === 'object' ? p.headers : {})) h[k.toLowerCase()] = v;
  const pick = (...keys) => keys.map((k) => p[k] ?? h[k.toLowerCase()]).find((v) => v !== undefined && v !== null && v !== '');
  const fromRaw = pick('from', 'sender', 'From');
  const from = addressesOf(fromRaw)[0] || null;
  const text = pick('text', 'plain', 'body', 'textBody', 'body-plain');
  const html = pick('html', 'htmlBody', 'body-html');
  const messageId = normalizeMessageId(pick('messageId', 'message_id', 'Message-ID', 'message-id'));
  const auto = String(pick('autoSubmitted', 'Auto-Submitted', 'auto-submitted') || '').toLowerCase();
  const precedence = String(pick('precedence', 'Precedence') || '').toLowerCase();
  const when = pick('date', 'timestamp', 'Date');
  const sentAt = when ? new Date(/^\d{10,13}$/.test(String(when)) ? Number(String(when).length === 10 ? when * 1000 : when) : when) : new Date();
  return {
    from, fromName: displayNameOf(fromRaw), to: addressesOf(pick('to', 'recipient', 'To')), cc: addressesOf(pick('cc', 'Cc')),
    subject: cleanSubject(pick('subject', 'Subject')), messageId,
    inReplyTo: normalizeMessageId(pick('inReplyTo', 'in_reply_to', 'In-Reply-To', 'in-reply-to')),
    references: pick('references', 'References') || null,
    bodyText: text != null ? String(text) : html != null ? stripHtml(html) : '',
    sentAt: Number.isNaN(+sentAt) ? new Date() : sentAt,
    auto: (!!auto && auto !== 'no') || /bulk|list|junk/.test(precedence),
  };
}

module.exports = { normalizeMessageId, referenceIds, subjectKey, cleanSubject, replySubject, addressesOf, displayNameOf, stripHtml, stripQuoted, mapInbound };
