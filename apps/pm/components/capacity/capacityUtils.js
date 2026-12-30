export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const mondayOf = (d = new Date()) => ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)))

export const addDays = (day, n) => {
  const [y, m, d] = day.split('-').map(Number)
  return ymd(new Date(y, m - 1, d + n))
}

export const dayLabel = (day, opts = { day: 'numeric', month: 'short' }) => new Date(`${day}T00:00:00`).toLocaleDateString(undefined, opts)

export const weekRange = (ws) => `${dayLabel(ws)} – ${dayLabel(addDays(ws, 6))}`

export const weekName = (ws) => {
  const now = mondayOf()
  if (ws === now) return 'This week'
  if (ws === addDays(now, 7)) return 'Next week'
  return weekRange(ws)
}

export const hours = (n) => `${Math.round((Number(n) || 0) * 10) / 10}h`

/** ok under 80%, full from 80%, over above capacity. Same limits as the API. */
export const loadState = (allocated, capacity) =>
  allocated > capacity ? 'over' : capacity > 0 && allocated >= capacity * 0.8 ? 'full' : 'ok'

/**
 * Due day for a task placed in a week: keeps its weekday, else Friday.
 * Never a day that has already passed in the current week.
 */
export const dueDayInWeek = (task, fromWeek, toWeek) => {
  let offset = 4
  if (task.scheduledDate && fromWeek) {
    const days = Math.round((new Date(`${task.scheduledDate}T00:00:00`) - new Date(`${fromWeek}T00:00:00`)) / 86400000)
    if (days >= 0 && days <= 6) offset = days
  }
  const due = addDays(toWeek, offset)
  const today = ymd(new Date())
  return toWeek === mondayOf() && due < today ? today : due
}
