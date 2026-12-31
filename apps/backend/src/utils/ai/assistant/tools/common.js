'use strict';

/** Helpers shared by assistant tools. Tools are READ ONLY: never import create/update/delete helpers here. */

const { windows, localMidnight, zoneParts } = require('../limits');

const MAX_ROWS = 5000; // rows pulled for in-memory totals; results are flagged `capped` beyond this
const DAY_MS = 24 * 60 * 60 * 1000;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(value) {
  if (!DATE_RE.test(String(value))) return null;
  const [y, m, d] = String(value).split('-').map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d ? { y, m, d } : null;
}

/**
 * Date range from tool input: { from?, to? } as YYYY-MM-DD in the org time zone (to is inclusive), or
 * { days } for "the last N days" up to now. Defaults to 30 days. Throws an exposed error on bad input.
 */
function parseRange(input = {}, tc, now = new Date()) {
  const fail = (m) => {
    const e = new Error(m);
    e.expose = true;
    throw e;
  };
  if (input.from || input.to) {
    const from = input.from ? parseDate(input.from) : null;
    const to = input.to ? parseDate(input.to) : null;
    if ((input.from && !from) || (input.to && !to)) fail('Dates must be YYYY-MM-DD.');
    const start = from ? localMidnight(from.y, from.m, from.d, tc.timeZone) : new Date(now.getTime() - 30 * DAY_MS);
    const end = to ? localMidnight(to.y, to.m, to.d + 1, tc.timeZone) : now;
    if (end <= start) fail('"to" must be after "from".');
    if (end - start > 366 * DAY_MS) fail('The range can be at most one year.');
    return { from: start, to: end, fromIso: start.toISOString(), toIso: end.toISOString() };
  }
  const days = Math.min(365, Math.max(1, Math.floor(Number(input.days) || 30)));
  const start = new Date(now.getTime() - days * DAY_MS);
  return { from: start, to: now, fromIso: start.toISOString(), toIso: now.toISOString(), days };
}

const rangeOut = (r) => ({ from: r.fromIso, to: r.toIso });

function userLabel(u) {
  if (!u) return null;
  const name = [u.firstName, u.lastName].filter(Boolean).join(' ').trim();
  return name || u.username || null;
}

const clampLimit = (value, def = 10, max = 25) => Math.min(max, Math.max(1, Math.floor(Number(value) || def)));

function tally(rows, keyFn) {
  const out = {};
  for (const r of rows) {
    const k = keyFn(r) || 'Unknown';
    out[k] = (out[k] || 0) + 1;
  }
  return out;
}

const topEntries = (obj, n = 10) =>
  Object.entries(obj)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([key, count]) => ({ key, count }));

const num = (v) => Number(v) || 0;
const round2 = (v) => Math.round(v * 100) / 100;

const RANGE_PROPS = {
  days: { type: 'integer', minimum: 1, maximum: 365, description: 'Look back this many days from now (default 30). Ignored when from or to is given.' },
  from: { type: 'string', maxLength: 10, description: 'Start date YYYY-MM-DD (organization time zone).' },
  to: { type: 'string', maxLength: 10, description: 'End date YYYY-MM-DD, inclusive.' },
};

/** A wall-clock date and time ("2027-01-04", "15:30") in the org time zone, as a Date. */
function zonedTime(date, time, timeZone) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const wanted = Date.UTC(y, m - 1, d, hh, mm);
  const p = zoneParts(new Date(wanted), timeZone);
  return new Date(wanted - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - wanted));
}

module.exports = { zonedTime, MAX_ROWS, DAY_MS, parseRange, rangeOut, userLabel, clampLimit, tally, topEntries, num, round2, RANGE_PROPS, windows, zoneParts };
