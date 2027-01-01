import { PM_TASK_STATUS_OPTIONS, changeOf, plural, stepOf, sumDays, trendPoints } from '@webfudge/ui'

const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 })
const count = (v) => number.format(v)
const hours = (v) => `${number.format(v)}h`
const share = (part, whole) => (whole ? (part / whole) * 100 : null)
const percent = (v) => (v == null ? '–' : `${Math.round(v)}%`)
const statusName = (key) => PM_TASK_STATUS_OPTIONS.find((s) => s.value === key)?.label || key

/** Everything the Work Reports page shows and exports, from the API report and the chosen period. */
export function buildWorkReport(data, range, { manager, scope }) {
  const { daily, summary: s, due } = data
  const total = (key) => sumDays(daily[key], range)
  const before = (key) => (range.before ? sumDays(daily[key], range.before) : null)
  const measure = (value, label, format) => ({ value, label, format, axisFormat: format, total: total(value), before: before(value), points: trendPoints(daily[value], range) })
  const finished = measure('finished', 'Finished', count)
  const created = measure('created', 'Added', count)
  const logged = measure('hours', 'Hours', hours)
  const onTime = share(total('onTime'), total('dated'))
  const billable = share(total('billable'), logged.total)
  const sparkline = (m) => m.points.map((p) => p.value)

  const kpis = [
    { title: 'Tasks finished', value: count(finished.total), ...changeOf(finished.total, finished.before), subtitle: `${count(created.total)} added`, trend: sparkline(finished) },
    { title: 'Finished on time', value: percent(onTime), ...changeOf(onTime, range.before ? share(before('onTime'), before('dated')) : null, { points: true }), subtitle: onTime == null ? 'No due dates yet' : `${count(total('onTime'))} of ${count(total('dated'))} tasks`, progress: onTime || 0 },
    { title: manager ? 'Hours logged' : 'Your hours', value: hours(logged.total), ...changeOf(logged.total, logged.before), subtitle: billable == null ? 'Nothing logged yet' : `${percent(billable)} billable`, trend: sparkline(logged) },
    { title: 'Overdue today', value: count(s.overdue), subtitle: s.overdue ? `of ${plural(s.open, 'open task')}` : 'Nothing is late', progress: share(s.overdue, s.open) || 0, href: '/projects' },
  ]
  const health = [
    { label: 'Usual time to finish a task', value: s.avgDaysToFinish == null ? '–' : plural(s.avgDaysToFinish, 'day') },
    { label: 'When late, late by', value: s.avgDaysLate == null ? '–' : plural(s.avgDaysLate, 'day') },
    { label: 'Billable share of hours', value: percent(billable) },
    { label: 'Open tasks with no owner', value: count(s.noOwner), tone: s.noOwner ? 'text-rose-ink' : '' },
    { label: 'Open tasks with no due date', value: count(s.noDueDate) },
  ]

  const num = (key, label, extra) => ({ key, label, type: 'number', ...extra })
  const work = [num('finished', 'Finished', { strong: true }), { key: 'onTimePct', label: 'On time', type: 'percent' }, num('open', 'Open'), num('overdue', 'Overdue')]
  const time = [{ key: 'hours', label: manager ? 'Hours' : 'Your hours', type: 'hours' }, { key: 'billablePct', label: 'Billable', type: 'percent' }]
  const sections = {
    projects: {
      title: 'Projects', hint: 'Finished and hours are for this period. Open, overdue and progress are as of today.', rows: data.projects,
      columns: [{ key: 'name', label: 'Project' }, { key: 'client', label: 'Client' }, ...work, ...time, { key: 'progress', label: 'Progress', type: 'percent' }],
    },
    people: manager && { title: 'People', hint: 'Tasks by the person they are assigned to, hours by who logged them.', rows: data.people, columns: [{ key: 'name', label: 'Name' }, ...work, ...time] },
    clients: { title: 'Hours by client', hint: manager ? 'Everyone’s logged time.' : 'Your logged time.', rows: data.clients, columns: [{ key: 'name', label: 'Client' }, ...time, { key: 'billableHours', label: 'Billable hours', type: 'hours' }] },
    statuses: { title: 'Open tasks by status', rows: data.statuses.map((x) => ({ id: x.status, label: statusName(x.status), ...x })), columns: [{ key: 'label', label: 'Status' }, num('count', 'Tasks')] },
    tasks: {
      title: 'Finished tasks', hint: 'Every task finished in this period.', pdf: false, rows: data.finishedTasks,
      columns: [{ key: 'name', label: 'Task' }, { key: 'project', label: 'Project' }, ...(manager ? [{ key: 'person', label: 'Person' }] : []), { key: 'due', label: 'Due', type: 'date' }, { key: 'finished', label: 'Finished', type: 'date' }, { key: 'onTime', label: 'On time', value: (t) => (t.onTime == null ? '' : t.onTime ? 'Yes' : 'No') }],
    },
  }

  return {
    kpis, health, sections, daily,
    measures: [finished, created, logged],
    flow: [['Due', due.total], ['Finished', due.done], ['On time', due.onTime]].map(([label, value]) => ({ label, value, text: count(value) })),
    file: {
      title: 'Work report',
      period: [range.text, scope].filter(Boolean).join(', '),
      figures: [...kpis.map((k) => ({ label: k.title, value: k.value })), ...health.slice(0, 4).map(({ label, value }) => ({ label, value }))],
      chart: { title: `Tasks finished by ${stepOf(range.from, range.to)}`, points: finished.points.map((p) => ({ label: p.label, value: p.value, text: count(p.value) })) },
      sections: [sections.projects, sections.people, sections.clients, sections.statuses, sections.tasks].filter(Boolean),
    },
  }
}
