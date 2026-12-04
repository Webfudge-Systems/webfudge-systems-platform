'use strict';

/**
 * Connect inbox analytics (C19, SaaS only): pure aggregation maths + a bounded org-scoped loader.
 *
 * Definitions (all timestamps are UTC in storage; the time zone only decides which local day a conversation falls on):
 *  - A conversation belongs to the range by its createdAt (the first inbound message creates it).
 *  - First response time = firstRespondedAt - createdAt. firstRespondedAt is stamped by the inbox with the send time of
 *    the first outbound reply. Conversations with no reply yet are NOT zeros: they are excluded and counted as `awaiting`.
 *    Negative values (clock skew, imports) are ignored. No business-hours adjustment.
 *  - Resolution time = resolvedAt - createdAt, only for conversations whose status is `resolved` now. Open / pending
 *    conversations (including re-opened ones with a stale resolvedAt) are excluded.
 *  - Median = middle value (mean of the two middle values when even). p90 = nearest rank, the ceil(0.9 * n)th smallest.
 *  - SLA: uses the same timers as the inbox (slaView). A conversation is tracked if it has a first-response or resolution
 *    due time; breached = answered/resolved late, or still unanswered past its due time. rate = breached / tracked.
 *  - resolvedBy is `human` for every resolved conversation until chatbots (C13/C14) record who resolved it.
 */
const { slaView } = require('./connect-inbox-ext');

const ROW_CAP = 5000;
const MAX_DAYS = 366;
const DAY = 86400000;
const UID = { conversation: 'api::connect.conversation' };

// ---- statistics --------------------------------------------------------------------------------
const sorted = (xs) => [...xs].sort((a, b) => a - b);
function median(xs) {
  if (!xs.length) return null;
  const s = sorted(xs);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function percentile(xs, p) {
  if (!xs.length) return null;
  const s = sorted(xs);
  return s[Math.max(0, Math.ceil((p / 100) * s.length) - 1)];
}

// ---- time zones / ranges -------------------------------------------------------------------------
function validTz(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}
const ymd = (date, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
function offsetMs(instant, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(instant).map((x) => [x.type, x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(instant.getTime() / 1000) * 1000;
}
/** UTC instant of 00:00 local on the given YYYY-MM-DD in tz. */
function localMidnight(dateStr, tz) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let t = guess - offsetMs(new Date(guess), tz);
  t = guess - offsetMs(new Date(t), tz);
  return new Date(t);
}
const addDays = (dateStr, n) => new Date(Date.parse(`${dateStr}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** from/to are inclusive local days (YYYY-MM-DD). Returns the half-open UTC interval [start, end). Default: last 30 days incl. today. */
function resolveRange({ from, to, tz = 'UTC' } = {}, now = new Date()) {
  if (!validTz(tz)) throw new Error('Unknown time zone');
  const today = ymd(now, tz);
  const toDay = to || today;
  const fromDay = from || addDays(toDay, -29);
  if (!isDate(fromDay) || !isDate(toDay)) throw new Error('Invalid date, use YYYY-MM-DD');
  if (fromDay > toDay) throw new Error('from is before to: range is empty');
  if ((Date.parse(toDay) - Date.parse(fromDay)) / DAY + 1 > MAX_DAYS) throw new Error(`Range is limited to ${MAX_DAYS} days`);
  return { from: fromDay, to: toDay, tz, start: localMidnight(fromDay, tz), end: localMidnight(addDays(toDay, 1), tz) };
}

// ---- metrics ---------------------------------------------------------------------------------
const secs = (a, b) => (new Date(b).getTime() - new Date(a).getTime()) / 1000;
const frtSeconds = (c) => (c.firstRespondedAt ? secs(c.createdAt, c.firstRespondedAt) : null);
const resSeconds = (c) => (c.status === 'resolved' && c.resolvedAt ? secs(c.createdAt, c.resolvedAt) : null);
const valid = (xs) => xs.filter((x) => x != null && x >= 0);
const stat = (xs, extra = {}) => ({ count: xs.length, medianSeconds: median(xs), p90Seconds: percentile(xs, 90), ...extra });

function slaStats(rows, now) {
  let tracked = 0;
  let breached = 0;
  for (const c of rows) {
    if (!c.firstResponseDueAt && !c.resolutionDueAt) continue;
    tracked += 1;
    if (slaView(c, now).breached) breached += 1;
  }
  return { tracked, breached, rate: tracked ? breached / tracked : null };
}

function summarize(rows, { now = new Date() } = {}) {
  const byStatus = { open: 0, pending: 0, resolved: 0 };
  const ch = new Map();
  for (const c of rows) {
    if (byStatus[c.status] !== undefined) byStatus[c.status] += 1;
    const key = c.channel?.id ?? 'none';
    const e = ch.get(key) || { channelId: c.channel?.id ?? null, name: c.channel?.name || null, type: c.channel?.type || 'unknown', count: 0 };
    e.count += 1;
    ch.set(key, e);
  }
  return {
    total: rows.length,
    byStatus,
    byChannel: [...ch.values()].sort((a, b) => b.count - a.count),
    firstResponse: stat(valid(rows.map(frtSeconds)), { awaiting: rows.filter((c) => !c.firstRespondedAt).length }),
    resolution: stat(valid(rows.map(resSeconds))),
    sla: slaStats(rows, now),
    // Fed by later tickets: chatbots (C13/C14) will set resolvedBy; broadcast campaigns (C8) will attribute won deals.
    resolvedBy: { human: byStatus.resolved, bot: 0, unknown: 0 },
    botVsHuman: { available: false, availableAfter: 'chatbots' },
    campaignRoi: { available: false, availableAfter: 'campaigns', dealsWon: null, revenue: null },
  };
}

function timeseries(rows, { from, to, tz = 'UTC' }) {
  const days = new Map();
  for (let d = from; d <= to; d = addDays(d, 1)) days.set(d, { date: d, count: 0, resolved: 0 });
  for (const c of rows) {
    const e = days.get(ymd(new Date(c.createdAt), tz));
    if (!e) continue;
    e.count += 1;
    if (c.status === 'resolved') e.resolved += 1;
  }
  return [...days.values()];
}

function leaderboard(rows, { now = new Date() } = {}) {
  const by = new Map();
  for (const c of rows) {
    if (!c.assignee) continue;
    const u = c.assignee;
    const e = by.get(u.id) || { userId: u.id, name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || u.email || `User ${u.id}`, rows: [] };
    e.rows.push(c);
    by.set(u.id, e);
  }
  return [...by.values()]
    .map(({ rows: rs, ...e }) => ({
      ...e,
      handled: rs.length,
      resolved: rs.filter((c) => c.status === 'resolved').length,
      medianFirstResponseSeconds: median(valid(rs.map(frtSeconds))),
      slaBreaches: slaStats(rs, now).breached,
    }))
    .sort((a, b) => b.handled - a.handled || a.userId - b.userId);
}

// ---- loading (org scoped, hard row cap) ----------------------------------------------------------
async function loadRows({ orgId, range, channelId, assigneeId }) {
  const where = { organization: orgId, createdAt: { $gte: range.start, $lt: range.end } };
  if (channelId) where.channel = channelId;
  if (assigneeId) where.assignee = assigneeId;
  const rows = await strapi.db.query(UID.conversation).findMany({
    where,
    select: ['id', 'status', 'createdAt', 'firstResponseDueAt', 'firstRespondedAt', 'resolutionDueAt', 'resolvedAt'],
    populate: { channel: { select: ['id', 'name', 'type'] }, assignee: { select: ['id', 'username', 'firstName', 'lastName', 'email'] } },
    orderBy: { createdAt: 'desc' },
    limit: ROW_CAP + 1,
  });
  const truncated = rows.length > ROW_CAP;
  return { rows: truncated ? rows.slice(0, ROW_CAP) : rows, truncated };
}

module.exports = { ROW_CAP, median, percentile, resolveRange, localMidnight, summarize, timeseries, leaderboard, loadRows };
