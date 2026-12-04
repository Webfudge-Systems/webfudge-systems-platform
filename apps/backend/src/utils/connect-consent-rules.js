'use strict';

/** Connect consent (C20): pure rules, no I/O. Fail-closed everywhere. */

const CATEGORIES = ['marketing', 'utility', 'authentication', 'service'];

const norm = (t) =>
  String(t ?? '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[.,!?;:'"“”‘’()\[\]{}\-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const STOP = new Set([
  'stop', 'stop all', 'unsubscribe', 'cancel', 'optout', 'opt out', 'quit',
  'band karo', 'band kar do', 'band kijiye', 'bandh karo', 'mat bhejo', 'message mat bhejo', 'msg band karo', 'rok do', 'roko',
  'बंद करो', 'बंद कर दो', 'रोको', 'मत भेजो',
].map(norm));
const START = new Set(['start', 'unstop', 'subscribe', 'optin', 'opt in', 'resubscribe', 'shuru karo', 'chalu karo', 'शुरू करो', 'चालू करो'].map(norm));

/** @returns {'stop'|'start'|null}  Only a message that IS the keyword counts, never one that contains it. */
function parseKeyword(text) {
  const t = norm(text);
  if (!t) return null;
  if (STOP.has(t)) return 'stop';
  if (START.has(t)) return 'start';
  return null;
}

/**
 * Category of an outbound message, derived server-side. A client may only make a message stricter.
 * Templates without a known category are treated as marketing (the template's own stored category
 * replaces this once templates are persisted).
 */
function resolveCategory(message = {}) {
  if (message.type === 'template') {
    const c = message.template?.category;
    return CATEGORIES.includes(c) ? c : 'marketing';
  }
  return message.category === 'marketing' ? 'marketing' : 'service';
}

/** @returns {{allowed: boolean, reason?: string}} */
function evaluateSend({ policy = {}, status = 'unknown', category }) {
  const cat = category === undefined ? 'marketing' : category; // fail closed
  const strict = status === 'opted_out';
  if (!CATEGORIES.includes(cat)) return { allowed: false, reason: 'unknown_category' };
  if (cat === 'authentication') return { allowed: true };
  if (cat === 'marketing') {
    if (strict) return { allowed: false, reason: 'opted_out' };
    if (policy.requireOptInForMarketing !== false && status !== 'opted_in') return { allowed: false, reason: 'no_opt_in' };
    return { allowed: true };
  }
  if (strict && policy.blockNonMarketingOnOptOut !== false) return { allowed: false, reason: 'opted_out' };
  return { allowed: true };
}

module.exports = { CATEGORIES, parseKeyword, resolveCategory, evaluateSend };
