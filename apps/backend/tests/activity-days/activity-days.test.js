'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { activityDays, appOf } = require('../../src/utils/activity-days');

test('groups by day, app and person, and finds the first day', () => {
  const ana = { id: 1, firstName: 'Ana', lastName: 'Rao' };
  const out = activityDays([
    { createdAt: '2026-12-02T10:00:00.000Z', subjectType: 'deal', actor: ana },
    { createdAt: new Date('2026-12-02T12:00:00.000Z'), subjectType: 'contact', actor: ana },
    { createdAt: '2026-12-01T09:00:00.000Z', subjectType: 'task', actor: { id: 2, email: 'b@x.test' } },
    { createdAt: '2026-12-03T09:00:00.000Z', subjectType: 'invitation', actor: null },
    { createdAt: null, subjectType: 'deal' },
  ]);
  assert.equal(out.firstDay, '2026-12-01');
  assert.deepEqual(out.people, { 1: 'Ana Rao', 2: 'b@x.test' });
  assert.deepEqual(out.rows.find((r) => r.day === '2026-12-02'), { day: '2026-12-02', app: 'grow', person: 1, count: 2 });
  assert.deepEqual(out.rows.find((r) => r.day === '2026-12-03'), { day: '2026-12-03', app: 'accounts', person: null, count: 1 });
});

test('nothing gives an empty answer', () => {
  assert.deepEqual(activityDays([]), { firstDay: '', rows: [], people: {} });
  assert.equal(appOf(undefined), 'grow');
});

test('a day is the day where the reader is', () => {
  const late = [{ createdAt: '2026-12-02T20:00:00.000Z', subjectType: 'deal' }];
  assert.equal(activityDays(late).firstDay, '2026-12-02');
  assert.equal(activityDays(late, -330).firstDay, '2026-12-03');
});
