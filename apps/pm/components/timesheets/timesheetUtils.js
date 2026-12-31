export const STATUS = {
  draft: { label: 'Draft', variant: 'default' },
  submitted: { label: 'Waiting for approval', variant: 'warning' },
  approved: { label: 'Approved', variant: 'success' },
  rejected: { label: 'Sent back', variant: 'danger' },
}

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100

/** Timesheets keep quarter hours, so show two decimals where they matter. */
export const fmtH = (n) => `${round2(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}h`

export const sum = (list) => round2(list.reduce((a, b) => a + (Number(b) || 0), 0))

export const isWeekend = (day) => [0, 6].includes(new Date(`${day}T00:00:00`).getDay())

/** "1.5", "1,5", "1:30", "1h 30m", "90m" → hours. Empty is 0. NaN when it cannot be read or is over a day. */
export function parseHours(text) {
  const s = String(text ?? '').trim().toLowerCase().replace(',', '.')
  if (!s) return 0
  let value = NaN
  const clock = s.match(/^(\d{1,2}):([0-5]\d)$/)
  const words = s.match(/^(?:(\d*\.?\d+)\s*h)?\s*(?:(\d+)\s*m)?$/)
  if (clock) value = Number(clock[1]) + Number(clock[2]) / 60
  else if (words) value = Number(words[1] || 0) + Number(words[2] || 0) / 60
  else if (/^(\d+\.?\d*|\.\d+)$/.test(s)) value = Number(s)
  return value >= 0 && value <= 24 ? round2(value) : NaN
}

/** One row per task. `list` keeps the order rows were added in, so nothing jumps while typing. */
export function buildRows(list, entries) {
  const rows = new Map(list.map((t) => [t.taskId, { ...t, hours: {}, total: 0 }]))
  for (const e of entries) {
    const id = e.task?.id
    if (!id) continue
    const row = rows.get(id) || { taskId: id, name: e.task.name, project: e.project?.name || '', hours: {}, total: 0 }
    row.hours[e.date] = round2((row.hours[e.date] || 0) + e.hours)
    row.total = round2(row.total + e.hours)
    row.billable = e.billable
    rows.set(id, row)
  }
  return [...rows.values()]
}

export const rowInfo = ({ taskId, name, project, billable }) => ({ taskId, name, project, billable })
