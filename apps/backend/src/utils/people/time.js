'use strict';

/** Fudge People calendar, leave and attendance arithmetic (pure). Days are 'YYYY-MM-DD' strings. */

const TIME_ZONE = process.env.PEOPLE_TIME_ZONE || 'Asia/Kolkata';
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const isMonth = (v) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(v || ''));
const safeDay = (v) => { try { return isDay(v); } catch (_) { return false; } };

/** Calendar day in the office time zone. */
const localDay = (at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at));
/** Minutes after local midnight. */
const localMinutes = (at) => {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at));
  const [h, m] = p.split(':').map(Number);
  return h * 60 + m;
};
/** Instant for a wall-clock time on a day in the office time zone. */
const atLocal = (day, hhmm) => {
  const guess = new Date(`${day}T${hhmm}:00Z`);
  const shown = Date.parse(`${localDay(guess)}T00:00:00Z`) + localMinutes(guess) * 60000;
  return new Date(2 * guess.getTime() - shown);
};
const toMinutes = (hhmm) => { const [h, m] = String(hhmm || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
const addDays = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
const eachDay = (from, to) => { const out = []; for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d); return out; };

const holidayApplies = (h, location) => !h.location || String(h.location).trim().toLowerCase() === String(location || '').trim().toLowerCase();

/** Days a person is expected to work between two dates. */
function workingDays({ from, to, weeklyOffs = [0], holidays = [], location }) {
  const off = new Set(holidays.filter((h) => holidayApplies(h, location)).map((h) => String(h.date).slice(0, 10)));
  return eachDay(from, to).filter((d) => !weeklyOffs.includes(weekday(d)) && !off.has(d));
}

/** Leave days a request uses inside [from, to]. */
function requestDays(req, cal, from = req.fromDate, to = req.toDate) {
  const a = req.fromDate > from ? req.fromDate : from;
  const b = req.toDate < to ? req.toDate : to;
  if (a > b) return 0;
  const n = workingDays({ ...cal, from: a, to: b }).length;
  return req.halfDay ? Math.min(0.5, n) : n;
}

const r1 = (n) => Math.round(n * 10) / 10;

/**
 * Balance of one leave type on `today`.
 * Years before People started tracking this person are not guessed: `opening` is what they had then.
 * requests: this person's requests of this type, any status.
 */
function leaveBalance({ type, joinedOn, trackedFrom, opening = 0, requests = [], cal, today }) {
  const year = Number(today.slice(0, 4));
  const annual = Number(type.annualDays) || 0;
  const startYear = Math.min(year, Number(String(trackedFrom || today).slice(0, 4)));
  const usedIn = (y, statuses) => requests.filter((r) => statuses.includes(r.status)).reduce((s, r) => s + requestDays(r, cal, `${y}-01-01`, `${y}-12-31`), 0);
  const grantedIn = (y) => {
    const joinYear = joinedOn ? Number(joinedOn.slice(0, 4)) : 0;
    if (joinYear > y) return 0;
    const first = joinYear === y ? Number(joinedOn.slice(5, 7)) : 1;
    const last = type.accrual === 'monthly' && y === year ? Number(today.slice(5, 7)) : 12;
    return Math.max(0, (annual / 12) * (last - first + 1));
  };
  let carried = Number(opening) || 0;
  for (let y = startYear; y < year; y++) carried = Math.max(0, Math.min(Number(type.carryForwardMax) || 0, carried + grantedIn(y) - usedIn(y, ['approved'])));
  const granted = grantedIn(year);
  const used = usedIn(year, ['approved']);
  const pending = usedIn(year, ['pending']);
  return { carried: r1(carried), granted: r1(granted), used: r1(used), pending: r1(pending), available: r1(carried + granted - used - pending) };
}

/** Metres between two points. */
function distance(a, b) {
  const rad = (x) => (x * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

const isLate = (checkIn, shift) => {
  const start = toMinutes(shift?.startTime);
  return start != null && checkIn ? localMinutes(checkIn) > start + (Number(shift.graceMinutes) || 0) : false;
};

module.exports = { TIME_ZONE, isDay: safeDay, isMonth, localDay, localMinutes, atLocal, toMinutes, addDays, weekday, eachDay, holidayApplies, workingDays, requestDays, leaveBalance, distance, isLate };
