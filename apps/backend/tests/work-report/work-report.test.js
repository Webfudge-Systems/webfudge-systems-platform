'use strict';

/** Fudge Work reports: the counting rules, without a database. npm run test:work-report */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildWorkReport } = require('../../src/utils/work-report');

const projects = [
  { id: 1, name: 'Website', slug: 'website', clientAccount: { id: 9, companyName: 'Karma' } },
  { id: 2, name: 'Quiet project' },
];
const ana = { id: 5, firstName: 'Ana', lastName: 'Rao' };
const task = (id, x) => ({ id, name: `Task ${id}`, status: 'SCHEDULED', createdAt: '2026-12-01T08:00:00Z', projects: [{ id: 1 }], assignee: ana, ...x });
const tasks = [
  task(1, { status: 'COMPLETED', completedAt: '2026-12-10T10:00:00Z', scheduledDate: '2026-12-10T00:00:00Z' }), // on the day: on time
  task(2, { status: 'COMPLETED', completedAt: '2026-12-15T10:00:00Z', scheduledDate: '2026-12-12T00:00:00Z' }), // 3 days late
  task(3, { status: 'COMPLETED', completedAt: '2026-11-02T10:00:00Z', createdAt: '2026-11-01T08:00:00Z' }), // before the period
  task(4, { scheduledDate: '2026-12-20T00:00:00Z' }), // overdue
  task(5, { status: 'CANCELLED', scheduledDate: '2026-12-20T00:00:00Z' }),
  task(6, { assignee: null }),
];
const entries = [
  { date: '2026-12-10', hours: 3, billable: true, project: { id: 1 }, user: ana },
  { date: '2026-12-11', hours: '1.5', billable: false, project: null, user: ana },
  { date: '2026-11-02', hours: 8, billable: true, project: { id: 1 }, user: ana },
];
const input = { projects, tasks, entries, from: '2026-12-01', to: '2026-12-31', today: '2026-12-31', people: true };

test('counts only what happened in the period, and open work as of today', () => {
  const r = buildWorkReport(input);
  assert.deepEqual(r.summary, { finished: 2, open: 2, overdue: 1, hours: 4.5, billableHours: 3, avgDaysToFinish: 11.5, avgDaysLate: 3, noOwner: 1, noDueDate: 1 });
  assert.deepEqual(r.due, { total: 3, done: 2, onTime: 1 });
  assert.deepEqual(r.statuses, [{ status: 'SCHEDULED', count: 2 }]);
});

test('days hold the whole history so an earlier period can be compared', () => {
  const r = buildWorkReport(input);
  assert.equal(r.daily.finished['2026-11-02'], 1);
  assert.equal(r.daily.hours['2026-11-02'], 8);
  assert.equal(r.firstDay, '2026-11-01');
});

test('rows per project, client and person', () => {
  const r = buildWorkReport(input);
  assert.equal(r.projects.length, 1, 'a project with nothing to show is left out');
  assert.deepEqual(r.projects[0], { id: 1, name: 'Website', slug: 'website', client: 'Karma', finished: 2, open: 2, overdue: 1, hours: 3, billableHours: 3, onTimePct: 50, billablePct: 100, progress: 60 });
  assert.deepEqual(r.clients.map((c) => [c.name, c.hours]), [['Karma', 3], ['No client', 1.5]]);
  assert.deepEqual([r.people[0].name, r.people[0].finished, r.people[0].hours], ['Ana Rao', 2, 4.5]);
  assert.deepEqual(r.finishedTasks.map((t) => t.onTime), [false, true]);
});

test('without the people table no names leave the server', () => {
  const r = buildWorkReport({ ...input, people: false });
  assert.deepEqual(r.people, []);
  assert.ok(!JSON.stringify(r).includes('Ana'));
});

test('no start date means everything, and an empty workspace is fine', () => {
  assert.equal(buildWorkReport({ ...input, from: null }).summary.finished, 3);
  const empty = buildWorkReport({ ...input, projects: [], tasks: [], entries: [] });
  assert.equal(empty.firstDay, null);
  assert.equal(empty.summary.finished, 0);
});
