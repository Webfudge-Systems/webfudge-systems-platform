'use strict';

/** Pure aggregation maths for Connect analytics (C19). No Strapi needed.  npm run test:connect-analytics */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const A = require('../../src/utils/connect-analytics');

const T0 = new Date('2026-03-10T10:00:00Z');
const min = (n) => new Date(T0.getTime() + n * 60000);
const conv = (o) => ({ id: 1, status: 'open', createdAt: T0, channel: { id: 1, type: 'whatsapp' }, assignee: null, ...o });

test('median and p90: odd, even, empty, single', () => {
  assert.equal(A.median([]), null);
  assert.equal(A.median([5]), 5);
  assert.equal(A.median([1, 3, 2]), 2);
  assert.equal(A.median([4, 1, 2, 3]), 2.5);
  assert.equal(A.percentile([], 90), null);
  assert.equal(A.percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90), 9, 'nearest rank: ceil(0.9*10)=9th');
  assert.equal(A.percentile([7], 90), 7);
});

test('first response / resolution: open and unanswered conversations are excluded, not counted as zero', () => {
  const rows = [
    conv({ id: 1, firstRespondedAt: min(2), status: 'resolved', resolvedAt: min(30) }),
    conv({ id: 2, firstRespondedAt: min(4) }), // open but answered: counts for FRT, not resolution
    conv({ id: 3 }), // no reply yet
    conv({ id: 4, firstRespondedAt: min(-5) }), // clock skew: ignored
    conv({ id: 5, status: 'open', resolvedAt: min(10) }), // reopened: resolvedAt is stale, not counted
  ];
  const s = A.summarize(rows, { now: min(1000) });
  assert.equal(s.firstResponse.count, 2);
  assert.equal(s.firstResponse.medianSeconds, 180);
  assert.equal(s.firstResponse.awaiting, 2, 'conversations 3 and 5 have no reply');
  assert.equal(s.resolution.count, 1);
  assert.equal(s.resolution.medianSeconds, 1800);
  assert.equal(s.resolution.p90Seconds, 1800);
});

test('status breakdown, by channel, bot-vs-human placeholder field', () => {
  const rows = [
    conv({ id: 1, status: 'open' }),
    conv({ id: 2, status: 'pending', channel: { id: 2, type: 'webchat' } }),
    conv({ id: 3, status: 'resolved', resolvedAt: min(5) }),
  ];
  const s = A.summarize(rows, { now: min(60) });
  assert.deepEqual(s.byStatus, { open: 1, pending: 1, resolved: 1 });
  assert.equal(s.total, 3);
  assert.deepEqual(s.byChannel.map((c) => [c.type, c.count]).sort(), [['webchat', 1], ['whatsapp', 2]]);
  assert.deepEqual(s.resolvedBy, { human: 1, bot: 0, unknown: 0 });
  assert.equal(s.campaignRoi.available, false);
  assert.equal(s.botVsHuman.available, false);
});

test('SLA: late answer and overdue-open are breaches; conversations without SLA excluded from the rate', () => {
  const rows = [
    conv({ id: 1, firstResponseDueAt: min(10), firstRespondedAt: min(5) }), // met
    conv({ id: 2, firstResponseDueAt: min(10), firstRespondedAt: min(15) }), // late
    conv({ id: 3, firstResponseDueAt: min(10) }), // open + overdue at now
    conv({ id: 4, firstResponseDueAt: min(500) }), // open, still ok
    conv({ id: 5 }), // no SLA configured
  ];
  const s = A.summarize(rows, { now: min(60) });
  assert.equal(s.sla.tracked, 4);
  assert.equal(s.sla.breached, 2);
  assert.equal(s.sla.rate, 0.5);
  assert.equal(A.summarize([conv({})], { now: min(1) }).sla.rate, null, 'no SLA rows -> null, not 0');
});

test('agent leaderboard: only assigned, sorted by handled desc', () => {
  const a1 = { id: 11, firstName: 'Ann' };
  const a2 = { id: 12, firstName: 'Bo' };
  const rows = [
    conv({ id: 1, assignee: a1, firstRespondedAt: min(2), status: 'resolved', resolvedAt: min(9) }),
    conv({ id: 2, assignee: a1, firstRespondedAt: min(6), firstResponseDueAt: min(3) }),
    conv({ id: 3, assignee: a2, firstRespondedAt: min(1) }),
    conv({ id: 4 }),
  ];
  const lb = A.leaderboard(rows, { now: min(100) });
  assert.deepEqual(lb.map((r) => r.userId), [11, 12]);
  assert.equal(lb[0].handled, 2);
  assert.equal(lb[0].resolved, 1);
  assert.equal(lb[0].medianFirstResponseSeconds, 240);
  assert.equal(lb[0].slaBreaches, 1);
  assert.equal(lb[1].medianFirstResponseSeconds, 60);
});

test('timezone: day buckets use the zone, storage stays UTC', () => {
  // 2026-03-10T20:00Z is already 2026-03-11 in Asia/Kolkata (+05:30) but still the 10th in UTC
  const rows = [conv({ id: 1, createdAt: new Date('2026-03-10T20:00:00Z') }), conv({ id: 2, createdAt: new Date('2026-03-10T05:00:00Z') })];
  assert.deepEqual(A.timeseries(rows, { tz: 'UTC', from: '2026-03-10', to: '2026-03-11' }).map((d) => [d.date, d.count]), [['2026-03-10', 2], ['2026-03-11', 0]]);
  assert.deepEqual(A.timeseries(rows, { tz: 'Asia/Kolkata', from: '2026-03-10', to: '2026-03-11' }).map((d) => [d.date, d.count]), [['2026-03-10', 1], ['2026-03-11', 1]]);
});

test('date range: inclusive local days, edges, validation', () => {
  const r = A.resolveRange({ from: '2026-03-10', to: '2026-03-10', tz: 'UTC' });
  assert.equal(r.start.toISOString(), '2026-03-10T00:00:00.000Z');
  assert.equal(r.end.toISOString(), '2026-03-11T00:00:00.000Z', 'end is exclusive: next local midnight');
  const k = A.resolveRange({ from: '2026-03-10', to: '2026-03-10', tz: 'Asia/Kolkata' });
  assert.equal(k.start.toISOString(), '2026-03-09T18:30:00.000Z');
  assert.equal(k.end.toISOString(), '2026-03-10T18:30:00.000Z');
  const ny = A.resolveRange({ from: '2026-03-08', to: '2026-03-08', tz: 'America/New_York' }); // DST day: 23h
  assert.equal(ny.end.getTime() - ny.start.getTime(), 23 * 3600000);
  assert.throws(() => A.resolveRange({ from: '2026-03-11', to: '2026-03-10' }), /before/);
  assert.throws(() => A.resolveRange({ from: 'nope', to: '2026-03-10' }), /date/);
  assert.throws(() => A.resolveRange({ from: '2024-01-01', to: '2026-03-10' }), /366/);
  assert.throws(() => A.resolveRange({ from: '2026-03-10', to: '2026-03-10', tz: 'Mars/Base' }), /time zone/);
  const d = A.resolveRange({}, new Date('2026-03-10T12:00:00Z'));
  assert.equal(d.to, '2026-03-10');
  assert.equal(d.from, '2026-02-09', 'default: last 30 days including today');
  // a conversation exactly at range end belongs to the next day, exactly at start belongs to range
  const inRange = (ts) => ts >= r.start && ts < r.end;
  assert.equal(inRange(new Date('2026-03-10T00:00:00Z')), true);
  assert.equal(inRange(new Date('2026-03-11T00:00:00Z')), false);
});
