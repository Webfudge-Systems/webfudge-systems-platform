'use strict';

/**
 * Fudge AI assistant limits: per-user windows (day, week) on top of the org's monthly pooled
 * credits (utils/ai creditStatus). Windows follow AI_CREDIT_TIMEZONE (default Asia/Kolkata): a day
 * resets at local midnight, a week on Monday 00:00. Counts come from stored rows, no counter table:
 *   messages = ai-message rows with role "user" (written only after the model answered)
 *   credits  = ai-usage rows with feature "assistant.chat"
 *
 *   AI_ASSISTANT_DAILY_MESSAGES   default 50
 *   AI_ASSISTANT_WEEKLY_MESSAGES  default 200
 *   AI_ASSISTANT_DAILY_CREDITS    default 40
 */

const { AiRateLimitedError } = require('@webfudge/ai');

const MESSAGE_UID = 'api::ai.ai-message';
const USAGE_UID = 'api::ai.ai-usage';
const FEATURE = 'assistant.chat';

function num(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function config(env = process.env) {
  return {
    dailyMessages: num(env.AI_ASSISTANT_DAILY_MESSAGES, 50),
    weeklyMessages: num(env.AI_ASSISTANT_WEEKLY_MESSAGES, 200),
    dailyCredits: num(env.AI_ASSISTANT_DAILY_CREDITS, 40),
  };
}

function timeZone(env = process.env) {
  return env.AI_CREDIT_TIMEZONE || 'Asia/Kolkata';
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function zoneParts(date, tz) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute, second: +p.second, weekday: p.weekday };
}

function offsetMs(date, tz) {
  const p = zoneParts(date, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
}

/** The instant that is local midnight of y-m-d in `tz` (day may overflow: day 0 = last day of the previous month). */
function localMidnight(y, m, d, tz) {
  const guess = Date.UTC(y, m - 1, d);
  let t = guess - offsetMs(new Date(guess), tz);
  t = guess - offsetMs(new Date(t), tz); // second pass settles DST edges
  return new Date(t);
}

function windows(now = new Date(), tz = timeZone()) {
  const p = zoneParts(now, tz);
  const wd = Math.max(0, WEEKDAYS.indexOf(p.weekday)); // days since Monday
  return {
    dayStart: localMidnight(p.year, p.month, p.day, tz),
    dayEnd: localMidnight(p.year, p.month, p.day + 1, tz),
    weekStart: localMidnight(p.year, p.month, p.day - wd, tz),
    weekEnd: localMidnight(p.year, p.month, p.day - wd + 7, tz),
  };
}

async function sumCredits(strapi, userId, since) {
  const rows = await strapi.entityService.findMany(USAGE_UID, {
    filters: { user: userId, feature: FEATURE, createdAt: { $gte: since.toISOString() } },
    fields: ['credits'],
    limit: 5000,
  });
  return rows.reduce((s, r) => s + (Number(r.credits) || 0), 0);
}

/** Usage against the per-user limits. */
async function userStatus(strapi, { userId, now = new Date(), env = process.env }) {
  const cfg = config(env);
  const w = windows(now, timeZone(env));
  const countMessages = (since) => strapi.entityService.count(MESSAGE_UID, { filters: { user: userId, role: 'user', createdAt: { $gte: since.toISOString() } } });
  const [dayMessages, weekMessages, dayCredits] = await Promise.all([countMessages(w.dayStart), countMessages(w.weekStart), sumCredits(strapi, userId, w.dayStart)]);
  return {
    timeZone: timeZone(env),
    day: {
      resetsAt: w.dayEnd.toISOString(),
      messages: { used: dayMessages, limit: cfg.dailyMessages },
      credits: { used: dayCredits, limit: cfg.dailyCredits },
    },
    week: {
      resetsAt: w.weekEnd.toISOString(),
      messages: { used: weekMessages, limit: cfg.weeklyMessages },
    },
  };
}

function limitError(window, kind, bucket, resetsAt) {
  const what = kind === 'credits' ? 'AI usage' : 'messages';
  const when = window === 'day' ? 'today' : 'this week';
  return new AiRateLimitedError(`You have used all your Fudge AI ${what} for ${when}. It resets on ${new Date(resetsAt).toLocaleString('en-IN', { timeZone: timeZone(), dateStyle: 'medium', timeStyle: 'short' })}.`, {
    window,
    kind,
    limit: bucket.limit,
    used: bucket.used,
    resetsAt,
  });
}

/** First exhausted window as an error, or null. */
function exceeded(status) {
  if (status.day.messages.used >= status.day.messages.limit) return limitError('day', 'messages', status.day.messages, status.day.resetsAt);
  if (status.day.credits.used >= status.day.credits.limit) return limitError('day', 'credits', status.day.credits, status.day.resetsAt);
  if (status.week.messages.used >= status.week.messages.limit) return limitError('week', 'messages', status.week.messages, status.week.resetsAt);
  return null;
}

/** Throws AiRateLimitedError (429) when a per-user window is used up. */
async function enforce(strapi, opts) {
  const err = exceeded(await userStatus(strapi, opts));
  if (err) throw err;
}

/** Credits-only check, cheap enough to run before every model call of a loop. */
async function enforceCredits(strapi, { userId, now = new Date(), env = process.env }) {
  const cfg = config(env);
  const w = windows(now, timeZone(env));
  const used = await sumCredits(strapi, userId, w.dayStart);
  if (used >= cfg.dailyCredits) throw limitError('day', 'credits', { used, limit: cfg.dailyCredits }, w.dayEnd.toISOString());
}

module.exports = { FEATURE, MESSAGE_UID, config, timeZone, zoneParts, localMidnight, windows, userStatus, exceeded, enforce, enforceCredits };
