'use strict';

/**
 * Pure logic for the Connect AI features (C15): sentiment heuristic, template-compliance checks and the
 * send-time calculation. No database, no model calls, so everything here is unit tested and is also the
 * non-AI fallback when credits run out or AI is off.
 */

// ---------- sentiment (English, Hindi, Hinglish) ----------
const NEGATIVE = [
  'worst', 'terrible', 'horrible', 'pathetic', 'useless', 'disappointed', 'unacceptable', 'rude', 'scam', 'fraud', 'cheat', 'cheated', 'waste', 'angry', 'furious', 'complaint', 'complain',
  'not happy', 'not working', 'never again', 'bad service', 'poor service', 'still waiting', 'no response', 'no reply', 'ignored', 'refund', 'chargeback', 'cancel', 'broken', 'damaged', 'wrong item', 'late', 'delay', 'delayed',
  'bakwas', 'bekaar', 'ghatiya', 'dhokha', 'dhoka', 'shikayat', 'shikayat', 'pareshan', 'naraz', 'gussa', 'bura', 'kharab', 'wapas', 'paisa wapas', 'nahi mila', 'nahi aaya', 'koi jawab nahi',
  'बकवास', 'बेकार', 'घटिया', 'धोखा', 'शिकायत', 'परेशान', 'नाराज', 'गुस्सा', 'खराब', 'वापस', 'रिफंड', 'जवाब नहीं', 'नहीं मिला',
];
const URGENT = [
  'urgent', 'urgently', 'asap', 'immediately', 'right now', 'emergency', 'today itself', 'legal', 'lawyer', 'consumer court', 'police', 'fir ', 'sue', 'escalate', 'manager', 'last warning',
  'turant', 'jaldi', 'abhi', 'foran', 'vakeel', 'court',
  'तुरंत', 'जल्दी', 'अभी', 'फौरन', 'वकील', 'कोर्ट', 'पुलिस',
];
const POSITIVE = [
  'thank', 'thanks', 'great', 'good', 'nice', 'awesome', 'excellent', 'perfect', 'love', 'happy', 'amazing', 'good service', 'helpful', 'appreciate',
  'dhanyavad', 'shukriya', 'badhiya', 'accha', 'achha', 'mast', 'shandar',
  'धन्यवाद', 'शुक्रिया', 'बढ़िया', 'अच्छा', 'शानदार',
];
const NEGATORS = /\b(not|no|never|nahi|nahin|na)\b|नहीं/i;

function norm(t) {
  return ` ${String(t || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ')} `;
}
function hits(text, list) {
  const out = [];
  for (const w of list) {
    const needle = /^[\x00-\x7f]+$/.test(w) ? ` ${w.trim()}` : w.trim(); // ASCII words must start at a word boundary
    const i = text.indexOf(needle);
    if (i !== -1) out.push({ word: w.trim(), at: i });
  }
  return out;
}

/** Cheap, free, deterministic sentiment of one message. label: negative | neutral | positive. */
function heuristicSentiment(raw) {
  const text = norm(raw);
  if (!text.trim()) return { label: 'neutral', urgent: false, score: 0, reasons: [], source: 'heuristic' };
  const neg = hits(text, NEGATIVE);
  const urg = hits(text, URGENT);
  let pos = hits(text, POSITIVE);
  // "not good" / "nahi accha": a negator right before a positive word flips it
  const flipped = pos.filter((p) => NEGATORS.test(text.slice(Math.max(0, p.at - 14), p.at)));
  pos = pos.filter((p) => !flipped.includes(p));
  const negScore = neg.length + flipped.length + (/!{2,}/.test(String(raw)) ? 0.5 : 0) + (isShouting(raw) ? 0.5 : 0);
  const score = Math.max(-1, Math.min(1, (pos.length - negScore) / 3));
  const label = negScore >= 1 && negScore > pos.length ? 'negative' : pos.length > negScore ? 'positive' : 'neutral';
  const reasons = [...neg.map((x) => x.word), ...flipped.map((x) => `not ${x.word}`), ...urg.map((x) => x.word)].slice(0, 5);
  return { label, urgent: urg.length > 0, score: Number(score.toFixed(2)), reasons, source: 'heuristic' };
}
function isShouting(raw) {
  const letters = String(raw || '').replace(/[^A-Za-z]/g, '');
  return letters.length >= 12 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.7;
}

const shouldAlert = (s) => Boolean(s && (s.label === 'negative' || s.urgent));

// ---------- template compliance (Meta WhatsApp template rules, best effort) ----------
const OPT_OUT = { en: 'Reply STOP to opt out.', hi: 'सदस्यता छोड़ने के लिए STOP लिखें।', hinglish: 'Opt out karne ke liye STOP likhein.' };
const RISKY = [/\bguaranteed (returns?|profit|income)\b/i, /\blottery\b/i, /\byou('| a)?re? a? ?winner\b/i, /\bclick here\b/i, /\bact now or\b/i, /\bwhatsapp\.com\b/i];
const MAX_BODY = 1024;

/**
 * @returns {{ ok: boolean, errors: string[], warnings: string[], variables: number[] }}
 * Errors would get the template rejected by Meta; warnings are advice. Only marketing needs an opt-out line.
 */
function checkTemplate(body, { category = 'marketing', language = 'en' } = {}) {
  const text = String(body || '');
  const errors = [];
  const warnings = [];
  if (!text.trim()) return { ok: false, errors: ['Message is empty.'], warnings, variables: [] };
  if (text.length > MAX_BODY) errors.push(`Body is ${text.length} characters; WhatsApp allows ${MAX_BODY}.`);
  const vars = [...text.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1]));
  const uniq = [...new Set(vars)].sort((a, b) => a - b);
  if (uniq.some((n, i) => n !== i + 1)) errors.push('Variables must be numbered {{1}}, {{2}}, ... with no gaps.');
  if (/\{\{\s*\d+\s*\}\}\s*\{\{\s*\d+\s*\}\}/.test(text)) errors.push('Two variables cannot be next to each other.');
  if (/^\s*\{\{/.test(text)) errors.push('The message cannot start with a variable.');
  if (/\}\}[\s.!?।]*$/.test(text)) errors.push('The message cannot end with a variable.');
  if (/\{\{|\}\}/.test(text.replace(/\{\{\s*\d+\s*\}\}/g, ''))) errors.push('Only numbered variables like {{1}} are allowed.');
  if (uniq.length && text.replace(/\{\{\s*\d+\s*\}\}/g, '').trim().length < uniq.length * 8) warnings.push('Too many variables for a short message; Meta may reject it.');
  if (/\n{4,}/.test(text)) errors.push('No more than three line breaks in a row.');
  if (/[\t]/.test(text)) errors.push('Tabs are not allowed.');
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters.length > 20 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.5) warnings.push('Too much capital lettering looks like spam.');
  if ((text.match(/\p{Extended_Pictographic}/gu) || []).length > 3) warnings.push('More than 3 emoji can hurt delivery.');
  for (const re of RISKY) if (re.test(text)) warnings.push(`Risky wording: "${(text.match(re) || [''])[0]}".`);
  if (category === 'marketing' && !/\bstop\b|opt[- ]?out|unsubscribe|रोकें|सदस्यता/i.test(text)) warnings.push(`Marketing messages should say how to opt out (e.g. "${OPT_OUT[language] || OPT_OUT.en}").`);
  return { ok: errors.length === 0, errors, warnings, variables: uniq };
}

/** Appends the opt-out line to marketing copy when it is missing and still fits. */
function withOptOut(body, { category, language }) {
  const text = String(body || '').trim();
  if (category !== 'marketing' || /\bstop\b|opt[- ]?out|unsubscribe|रोकें|सदस्यता/i.test(text)) return { body: text, added: false };
  const line = OPT_OUT[language] || OPT_OUT.en;
  return text.length + 2 + line.length <= MAX_BODY ? { body: `${text}\n\n${line}`, added: true } : { body: text, added: false };
}

// ---------- best send time ----------
const DEFAULT_HOURS = [11, 18]; // late morning, early evening: used when there is no data at all
const HALF_LIFE_DAYS = 30;

function partsIn(date, timeZone) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(date);
  const get = (t) => f.find((p) => p.type === t)?.value;
  return { hour: Number(get('hour')), minute: Number(get('minute')), weekday: get('weekday') };
}
const hourLabel = (h) => `${String(h).padStart(2, '0')}:00-${String((h + 1) % 24).padStart(2, '0')}:00`;

/** First moment (on the next 36h, 15-minute steps) when the local clock reads `hour`:00. */
function nextOccurrence(hour, timeZone, now = new Date()) {
  const start = Math.ceil(now.getTime() / 900000) * 900000;
  for (let i = 0; i < 36 * 4; i += 1) {
    const d = new Date(start + i * 900000);
    const p = partsIn(d, timeZone);
    if (p.hour === hour && p.minute === 0 && d > now) return d;
  }
  return null;
}

/**
 * events: [{ at: Date|string, weight?: number }] — engagement moments (customer replies, read receipts).
 * Newer events count more (30-day half-life). Returns the best hours and the next time they occur.
 */
function computeSendTime(events, { timeZone = 'Asia/Kolkata', now = new Date() } = {}) {
  const buckets = new Array(24).fill(0);
  const days = {};
  let samples = 0;
  for (const e of events || []) {
    const at = new Date(e.at);
    if (Number.isNaN(at.getTime()) || at > now) continue;
    const w = (Number(e.weight) || 1) * 0.5 ** ((now - at) / 864e5 / HALF_LIFE_DAYS);
    const p = partsIn(at, timeZone);
    buckets[p.hour] += w;
    days[p.weekday] = (days[p.weekday] || 0) + w;
    samples += 1;
  }
  const total = buckets.reduce((a, b) => a + b, 0);
  if (!samples || total <= 0) return { samples: 0, bestHour: null, windows: [], bestDay: null };
  const ranked = buckets.map((score, hour) => ({ hour, score })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.hour - b.hour).slice(0, 3);
  const bestDay = Object.entries(days).sort((a, b) => b[1] - a[1])[0][0];
  return {
    samples,
    bestHour: ranked[0].hour,
    bestDay,
    windows: ranked.map((x) => ({ hour: x.hour, label: hourLabel(x.hour), share: Number((x.score / total).toFixed(2)) })),
  };
}

const confidenceOf = (samples) => (samples >= 20 ? 'high' : samples >= 6 ? 'medium' : 'low');

/** Falls back contact/segment -> organization -> default hours. `scoped` and `orgWide` are event lists. */
function recommendSendTime({ scoped = [], orgWide = [], timeZone = 'Asia/Kolkata', now = new Date(), minScoped = 3, minOrg = 10 } = {}) {
  let basis = 'default';
  let r = computeSendTime(scoped, { timeZone, now });
  if (r.samples >= minScoped) basis = 'scoped';
  else {
    r = computeSendTime(orgWide, { timeZone, now });
    if (r.samples >= minOrg) basis = 'org';
    else {
      r = { samples: 0, bestHour: DEFAULT_HOURS[0], bestDay: null, windows: DEFAULT_HOURS.map((hour) => ({ hour, label: hourLabel(hour), share: null })) };
    }
  }
  const nextAt = nextOccurrence(r.bestHour, timeZone, now);
  return { basis, samples: r.samples, confidence: basis === 'default' ? 'none' : confidenceOf(r.samples), timeZone, bestHour: r.bestHour, bestDay: r.bestDay, windows: r.windows, nextAt: nextAt ? nextAt.toISOString() : null };
}

module.exports = { heuristicSentiment, shouldAlert, checkTemplate, withOptOut, OPT_OUT, MAX_BODY, computeSendTime, recommendSendTime, nextOccurrence, DEFAULT_HOURS };
