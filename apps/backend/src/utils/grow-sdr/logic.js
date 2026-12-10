'use strict';

/** G12 AI SDR: pure helpers (no Strapi, no network). Unit tested. */
const { isOnline } = require('../connect-webchat');
const { partsIn, localToUtc, validTimezone } = require('../booking');

const ACTIVE = ['scheduled', 'waiting_approval', 'awaiting_reply', 'qualifying', 'booking'];
const HUMAN_RE = /\b(human|real person|someone|somebody|representative|agent|executive|manager|salesperson|call me|phone me|talk to|speak to|insaan|bande se)\b/i;
const STOP_RE = /^\s*(stop|unsubscribe|cancel|not interested|no thanks?|no thank you|don'?t message|do not contact)\b/i;

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'there';
const fill = (tpl, vars) => String(tpl || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (vars[k] !== undefined && vars[k] !== null && vars[k] !== '' ? String(vars[k]) : k === 'name' ? 'there' : ''));

const wantsHuman = (text, keywords = []) => {
  const t = String(text || '');
  return HUMAN_RE.test(t) || keywords.some((k) => k && t.toLowerCase().includes(String(k).toLowerCase()));
};
const wantsStop = (text) => STOP_RE.test(String(text || ''));

/** "3" / "option 2" / "2nd" -> 2, only when it is a clear pick among `n` offered slots. */
function parseSlotPick(text, n) {
  const t = String(text || '').trim().toLowerCase();
  const m = /^(?:option|slot|number|no\.?|#)?\s*([1-9])(?:st|nd|rd|th)?\.?\s*(?:please|pls|ok|okay|works|is fine)?[.!]*$/.exec(t);
  const v = m ? Number(m[1]) : 0;
  return v >= 1 && v <= n ? v : 0;
}

/** Number from "5 lakh", "50k", "1.5 cr", "₹2,00,000", "10 lakhs" (rupees). null when there is no number. */
function parseMoney(text) {
  const t = String(text || '').toLowerCase().replace(/,/g, '');
  const m = /(\d+(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|l\b|cr|crores?|m\b|million)?/.exec(t);
  if (!m) return null;
  const mult = { k: 1e3, thousand: 1e3, l: 1e5, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7, m: 1e6, million: 1e6 }[m[2] || ''] || 1;
  const v = Number(m[1]) * mult;
  return Number.isFinite(v) ? Math.round(v) : null;
}

/** Next instant (UTC) the working hours open at or after `now`; `now` itself when inside the hours or hours are off. */
function nextOpen(hours, now = new Date()) {
  if (!hours?.enabled || isOnline(hours, now)) return now;
  const tz = validTimezone(hours.timezone) ? hours.timezone : 'UTC';
  const [sh, sm] = String(hours.start).split(':').map(Number);
  for (let i = 0; i <= 8; i += 1) {
    const p = partsIn(new Date(now.getTime() + i * 86400000), tz);
    const day = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(p.wd);
    if (!hours.days.includes(day)) continue;
    const open = localToUtc(p.y, p.m, p.d, sh, sm, tz);
    if (open > now) return open;
  }
  return new Date(now.getTime() + 3600000);
}

/** Spread up to `count` slots over different days first (earliest slot of each day), then fill. */
function pickSlots(slots, count) {
  const byDay = new Map();
  for (const s of slots) {
    const d = s.slice(0, 10);
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(s);
  }
  const picked = [];
  for (const arr of byDay.values()) if (picked.length < count) picked.push(arr[0]);
  for (const s of slots) if (picked.length < count && !picked.includes(s)) picked.push(s);
  return picked.sort();
}

function formatSlot(iso, tz) {
  try {
    return new Intl.DateTimeFormat('en-IN', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));
  } catch {
    return iso;
  }
}

const nextQuestion = (questions, answers) => (questions || []).find((q) => !answers?.[q.key]) || null;

/** Plain-text handoff note for the rep: what the lead said, what is missing, why a person is needed. */
function buildSummary({ lead, answers = {}, questions = [], score, meeting, reason, lastMessages = [] }) {
  const lines = [`AI SDR handoff for ${lead?.companyName || 'lead'}`, `Why a person is needed: ${REASON_TEXT[reason] || reason}`];
  const done = questions.filter((q) => answers[q.key]).map((q) => `• ${q.text} ${answers[q.key].value}`);
  const missing = questions.filter((q) => !answers[q.key]).map((q) => `• ${q.text}`);
  lines.push(done.length ? `What the lead told us:\n${done.join('\n')}` : 'The lead has not answered any question yet.');
  if (missing.length) lines.push(`Still unanswered:\n${missing.join('\n')}`);
  if (score) lines.push(`Lead score: ${score.score}/100 (${score.label})${score.nextStep ? `. Suggested next step: ${score.nextStep}` : ''}`);
  if (meeting) lines.push(`Booked: ${meeting.when}`);
  if (lastMessages.length) lines.push(`Last messages:\n${lastMessages.map((m) => `${m.direction === 'inbound' ? 'Lead' : 'AI'}: ${String(m.body || '').slice(0, 160)}`).join('\n')}`);
  return lines.join('\n');
}

const REASON_TEXT = {
  booked: 'a meeting is booked; the rep takes it from here',
  requested_human: 'the lead asked to talk to a person',
  keyword: 'the lead used a handoff keyword',
  unsure: 'the AI was not sure it understood the lead',
  question_needs_human: 'the lead asked something the knowledge base cannot answer',
  max_turns: 'the conversation ran past the turn limit',
  credits_exhausted: 'the AI credits for this month are used up',
  ai_error: 'the AI model could not be reached',
  no_slots: 'no free meeting slot was available',
  low_score: 'the lead scored below the booking threshold',
  declined_booking: 'the lead did not pick a slot',
  non_text: 'the lead sent something other than text',
  no_template: 'the window is closed and no approved opener template is set',
};

module.exports = { ACTIVE, REASON_TEXT, firstName, fill, wantsHuman, wantsStop, parseSlotPick, parseMoney, nextOpen, pickSlots, formatSlot, nextQuestion, buildSummary };
