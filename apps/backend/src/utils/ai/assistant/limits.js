'use strict';

/**
 * Fudge Nexa limits per user, counted in tokens like Claude or ChatGPT (not messages): a short "hi"
 * costs a few hundred tokens, a question that reads three apps costs thousands. Windows follow
 * AI_CREDIT_TIMEZONE (default Asia/Kolkata): a day resets at local midnight, a week on Monday 00:00.
 * Tokens are summed from ai-usage rows (input + output + cache writes) of every AI feature the
 * user triggered, so chat, drafting and replies share one meter. Work the AI does on its own with
 * no user (auto replies) is metered against the organization's monthly credits instead.
 * No counter table: the rows are the truth.
 *
 *   AI_ASSISTANT_DAILY_TOKENS   default 200000
 *   AI_ASSISTANT_WEEKLY_TOKENS  default 1000000
 *
 * A call that starts under the limit may finish over it (like Claude): the next one is refused.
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
    dailyTokens: num(env.AI_ASSISTANT_DAILY_TOKENS, 200000),
    weeklyTokens: num(env.AI_ASSISTANT_WEEKLY_TOKENS, 1000000),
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

async function sumTokens(strapi, userId, since) {
  const rows = await strapi.entityService.findMany(USAGE_UID, {
    filters: { user: userId, createdAt: { $gte: since.toISOString() } },
    fields: ['inputTokens', 'outputTokens', 'cacheWriteTokens'],
    limit: 20000,
  });
  return rows.reduce((s, r) => s + (Number(r.inputTokens) || 0) + (Number(r.outputTokens) || 0) + (Number(r.cacheWriteTokens) || 0), 0);
}

/** Usage against the per-user limits. */
async function userStatus(strapi, { userId, now = new Date(), env = process.env }) {
  const cfg = config(env);
  const w = windows(now, timeZone(env));
  const [day, week] = await Promise.all([sumTokens(strapi, userId, w.dayStart), sumTokens(strapi, userId, w.weekStart)]);
  return {
    timeZone: timeZone(env),
    day: { resetsAt: w.dayEnd.toISOString(), tokens: { used: day, limit: cfg.dailyTokens } },
    week: { resetsAt: w.weekEnd.toISOString(), tokens: { used: week, limit: cfg.weeklyTokens } },
  };
}

function limitError(window, bucket, resetsAt) {
  const when = window === 'day' ? 'today' : 'this week';
  return new AiRateLimitedError(`You have used all your Fudge Nexa usage for ${when}. It resets on ${new Date(resetsAt).toLocaleString('en-IN', { timeZone: timeZone(), dateStyle: 'medium', timeStyle: 'short' })}.`, {
    window,
    kind: 'tokens',
    limit: bucket.limit,
    used: bucket.used,
    resetsAt,
  });
}

/** First exhausted window as an error, or null. */
function exceeded(status) {
  if (status.day.tokens.used >= status.day.tokens.limit) return limitError('day', status.day.tokens, status.day.resetsAt);
  if (status.week.tokens.used >= status.week.tokens.limit) return limitError('week', status.week.tokens, status.week.resetsAt);
  return null;
}

/** Throws AiRateLimitedError (429) when a per-user window is used up. Cheap enough to run before every model call. */
async function enforce(strapi, opts) {
  const err = exceeded(await userStatus(strapi, opts));
  if (err) throw err;
}

module.exports = { FEATURE, MESSAGE_UID, config, timeZone, zoneParts, localMidnight, windows, userStatus, exceeded, enforce };
