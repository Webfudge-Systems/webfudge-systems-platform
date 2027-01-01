import { changeOf, perDay, plural, sumDays, trendPoints } from '@webfudge/ui'
import { ACTIVITY_APPS, personName } from './activity'

/** Everything the Dashboard draws, from the member list and the daily activity counts. */

export const memberStatus = (u) => (u.blocked ? 'suspended' : u.confirmed === false ? 'invited' : 'active')

const inside = (day, period) => Boolean(period) && day >= period.from && day <= period.to

/** People per name, most first, with the rest added up so the list stays short. */
function topGroups(users, namesOf, max = 5) {
  const counts = new Map()
  for (const u of users) for (const name of namesOf(u)) counts.set(name, (counts.get(name) || 0) + 1)
  const all = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  const rest = all.slice(max).reduce((n, g) => n + g.count, 0)
  return rest ? [...all.slice(0, max), { name: 'Everyone else', count: rest }] : all
}

export function buildTeamReport({ users, daily, invites, range }) {
  const active = users.filter((u) => memberStatus(u) === 'active')
  const waiting = users.filter((u) => memberStatus(u) === 'invited').length + invites
  const rows = daily?.rows || []
  const now = { from: range.from, to: range.to }
  const was = range.before

  const byDay = (app) => perDay(rows.filter((r) => !app || r.app === app), (r) => r.day, (r) => r.count)
  const all = byDay()
  const measure = (value, label, days) => ({ value, label, format: (n) => n.toLocaleString('en-IN'), points: trendPoints(days, range), total: sumDays(days, now), before: was ? sumDays(days, was) : null })
  const measures = [
    measure('all', 'Everything', all),
    ...Object.entries(ACTIVITY_APPS).map(([app, label]) => measure(app, label, byDay(app))).filter((m) => m.total || m.before),
  ]

  // Only people who are still members count, so "4 of 5 people" always adds up.
  const members = new Map(active.map((u) => [String(u.id), u]))
  const doneBy = (period) => {
    const out = new Map()
    for (const r of rows) if (members.has(String(r.person)) && inside(r.day, period)) out.set(String(r.person), (out.get(String(r.person)) || 0) + r.count)
    return out
  }
  const doneNow = doneBy(now)
  const busy = doneNow.size
  const top = [...doneNow].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, count]) => ({ id, count, name: personName(members.get(id)) || daily.people[id], role: members.get(id).role }))
  const share = active.length ? Math.round((busy / active.length) * 100) : 0
  const total = measures[0].total

  return {
    kpis: [
      { title: 'Members', value: active.length, subtitle: waiting ? `${waiting} invited` : 'Everyone has joined', progress: active.length + waiting ? (active.length / (active.length + waiting)) * 100 : 0, href: '/users' },
      { title: 'Active people', value: busy, ...changeOf(busy, was ? doneBy(was).size : null), subtitle: `${share}% of members`, progress: share, href: '/users' },
      { title: 'Things done', value: total.toLocaleString('en-IN'), ...changeOf(total, measures[0].before), subtitle: 'In this period', trend: measures[0].points.map((p) => p.value), href: '/audit-logs' },
      { title: 'Invitations waiting', value: waiting, subtitle: waiting ? 'Not accepted yet' : 'Nothing waiting', progress: active.length + waiting ? (waiting / (active.length + waiting)) * 100 : 0, href: '/users' },
    ],
    measures,
    flow: [
      { label: 'Invited', value: users.length + invites, text: plural(users.length + invites, 'person', 'people') },
      { label: 'Joined', value: active.length, text: plural(active.length, 'person', 'people') },
      { label: 'Active', value: busy, text: plural(busy, 'person', 'people') },
    ],
    top,
    days: all,
    departments: topGroups(active, (u) => (u.departments?.length ? u.departments.map((d) => d.name) : [])),
    roles: topGroups(active, (u) => [u.role || 'Member'], 6),
    noDepartment: active.filter((u) => !u.departments?.length).length,
  }
}
