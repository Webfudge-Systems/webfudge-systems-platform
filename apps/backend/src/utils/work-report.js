'use strict';

/**
 * Numbers for the Fudge Work Reports page. Pure function (no DB): the controller loads the projects the
 * user may see, their tasks and the logged hours, and hands them here.
 *
 *   - finished in the period uses completedAt (tasks finished before that field existed use updatedAt)
 *   - "due" is the cohort of tasks with a due date inside the period, cancelled ones left out
 *   - open, overdue and progress are as of today
 *   - `daily` holds every day there is, so the page can draw trends and compare with an earlier period
 */

const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const day = (v) => {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};
const userName = (u) => (u ? [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || u.email || `User #${u.id}` : null);

const isDone = (t) => t.status === 'COMPLETED';
const isOpen = (t) => t.status !== 'COMPLETED' && t.status !== 'CANCELLED';
const doneDay = (t) => (isDone(t) ? day(t.completedAt || t.updatedAt) : null);
const dueDay = (t) => day(t.scheduledDate);
const wasOnTime = (t) => doneDay(t) <= dueDay(t);

function perDay(rows, dateOf, pick = () => 1) {
  const out = {};
  for (const r of rows) {
    const k = dateOf(r);
    if (k) out[k] = r1((out[k] || 0) + pick(r));
  }
  return out;
}

/**
 * @param {{ projects: object[], tasks: object[], entries: object[], from: string|null, to: string, today: string, people: boolean }} input
 *   `from` null means from the first record. `people` adds the table per person (managers only).
 */
function buildWorkReport({ projects, tasks, entries, from, to, today, people }) {
  const within = (d) => Boolean(d) && (!from || d >= from) && d <= to;
  const overdue = (t) => isOpen(t) && Boolean(dueDay(t)) && dueDay(t) < today;
  const hoursOf = (e) => Number(e.hours) || 0;

  const finished = tasks.filter((t) => within(doneDay(t)));
  const due = tasks.filter((t) => t.status !== 'CANCELLED' && within(dueDay(t)));
  const logged = entries.filter((e) => within(day(e.date)));
  const billable = (e) => (e.billable !== false ? hoursOf(e) : 0);
  const sum = (rows, pick) => rows.reduce((a, x) => a + pick(x), 0);

  const daily = {
    finished: perDay(tasks.filter(isDone), doneDay),
    created: perDay(tasks, (t) => day(t.createdAt)),
    hours: perDay(entries, (e) => day(e.date), hoursOf),
    billable: perDay(entries, (e) => day(e.date), billable),
    // Finished tasks that had a due date, and those of them finished by then: on-time share of any period.
    dated: perDay(tasks.filter((t) => isDone(t) && dueDay(t)), doneDay),
    onTime: perDay(tasks.filter((t) => isDone(t) && dueDay(t) && wasOnTime(t)), doneDay),
  };

  const spans = finished.map((t) => (new Date(doneDay(t)) - new Date(day(t.startDate) || day(t.createdAt))) / 86400000).filter((n) => Number.isFinite(n) && n >= 0);
  const lateBy = finished.filter((t) => dueDay(t) && !wasOnTime(t)).map((t) => (new Date(doneDay(t)) - new Date(dueDay(t))) / 86400000);
  const avg = (list) => (list.length ? r1(list.reduce((a, b) => a + b, 0) / list.length) : null);

  const openNow = tasks.filter(isOpen);
  const statuses = {};
  for (const t of openNow) statuses[t.status || 'SCHEDULED'] = (statuses[t.status || 'SCHEDULED'] || 0) + 1;

  // One row per project, client or person, all counted the same way.
  const rowFor = (map, id, base) => {
    if (!map.has(id)) map.set(id, { id, ...base, finished: 0, dated: 0, onTime: 0, open: 0, overdue: 0, hours: 0, billableHours: 0, total: 0, done: 0 });
    return map.get(id);
  };
  const countTask = (row, t) => {
    if (t.status !== 'CANCELLED') row.total += 1;
    if (isDone(t)) row.done += 1;
    if (isOpen(t)) row.open += 1;
    if (overdue(t)) row.overdue += 1;
    if (within(doneDay(t))) {
      row.finished += 1;
      if (dueDay(t)) {
        row.dated += 1;
        if (wasOnTime(t)) row.onTime += 1;
      }
    }
  };
  const close = ({ dated, onTime, total, done, ...row }) => ({
    ...row,
    hours: r1(row.hours),
    billableHours: r1(row.billableHours),
    onTimePct: dated ? Math.round((onTime / dated) * 100) : null,
    billablePct: row.hours ? Math.round((row.billableHours / row.hours) * 100) : null,
    progress: total ? Math.round((done / total) * 100) : null,
  });

  const byProject = new Map();
  const info = new Map(projects.map((p) => [p.id, p]));
  for (const p of projects) rowFor(byProject, p.id, { name: p.name, slug: p.slug || null, client: p.clientAccount?.companyName || null });
  for (const t of tasks) for (const p of t.projects || []) if (byProject.has(p.id)) countTask(byProject.get(p.id), t);

  const byClient = new Map();
  const byPerson = new Map();
  for (const t of tasks) if (t.assignee) countTask(rowFor(byPerson, t.assignee.id, { name: userName(t.assignee) }), t);
  for (const e of logged) {
    const rows = [];
    if (e.project && byProject.has(e.project.id)) rows.push(byProject.get(e.project.id));
    const client = info.get(e.project?.id)?.clientAccount;
    rows.push(rowFor(byClient, client?.id || 0, { name: client?.companyName || 'No client' }));
    if (e.user) rows.push(rowFor(byPerson, e.user.id, { name: userName(e.user) }));
    for (const r of rows) {
      r.hours += hoursOf(e);
      r.billableHours += billable(e);
    }
  }
  const active = (r) => r.finished || r.open || r.hours;

  return {
    firstDay: Object.values(daily).flatMap(Object.keys).sort()[0] || null,
    daily,
    summary: {
      finished: finished.length,
      open: openNow.length,
      overdue: openNow.filter(overdue).length,
      hours: r1(sum(logged, hoursOf)),
      billableHours: r1(sum(logged, billable)),
      avgDaysToFinish: avg(spans),
      avgDaysLate: avg(lateBy),
      noOwner: openNow.filter((t) => !t.assignee).length,
      noDueDate: openNow.filter((t) => !dueDay(t)).length,
    },
    due: { total: due.length, done: due.filter(isDone).length, onTime: due.filter((t) => isDone(t) && wasOnTime(t)).length },
    statuses: Object.entries(statuses).map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count),
    projects: [...byProject.values()].filter(active).map(close).sort((a, b) => b.finished - a.finished || b.hours - a.hours || b.open - a.open),
    clients: [...byClient.values()].map(close).sort((a, b) => b.hours - a.hours),
    people: people ? [...byPerson.values()].filter(active).map(close).sort((a, b) => b.finished - a.finished || b.hours - a.hours) : [],
    finishedTasks: finished
      .map((t) => ({
        id: t.id,
        name: t.name,
        project: (t.projects || []).map((p) => info.get(p.id)?.name).filter(Boolean).join(', ') || null,
        person: people ? userName(t.assignee) : undefined,
        due: dueDay(t),
        finished: doneDay(t),
        onTime: dueDay(t) ? wasOnTime(t) : null,
      }))
      .sort((a, b) => b.finished.localeCompare(a.finished)),
  };
}

module.exports = { buildWorkReport, userName };
