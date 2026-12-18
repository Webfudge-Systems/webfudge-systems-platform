// Real mini-graph data for KPI cards. Every helper returns undefined when there is
// nothing real to draw, so callers can pass the result straight to KPICard.

const DAY = 86400000

function startOfDay(d) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

/**
 * Count records per day for the last `days` days (oldest first) using a date field.
 * Returns undefined when no record falls inside the window.
 * @param {object[]} rows
 * @param {string|function} field - key on the row or (row) => date
 * @param {number} days
 */
export function dailyCountSeries(rows, field = 'createdAt', days = 14) {
  if (!Array.isArray(rows) || rows.length === 0) return undefined
  const today = startOfDay(new Date()).getTime()
  const counts = new Array(days).fill(0)
  let hits = 0
  for (const row of rows) {
    const raw = typeof field === 'function' ? field(row) : row?.[field] ?? row?.attributes?.[field]
    if (!raw) continue
    const t = new Date(raw)
    if (Number.isNaN(t.getTime())) continue
    const idx = days - 1 - Math.round((today - startOfDay(t).getTime()) / DAY)
    if (idx >= 0 && idx < days) {
      counts[idx] += 1
      hits += 1
    }
  }
  return hits > 0 ? counts : undefined
}

/** Cumulative version of a daily series (running total), for "total" style cards. */
export function cumulativeSeries(series) {
  if (!series) return undefined
  let sum = 0
  return series.map((v) => (sum += v))
}

/** Ratio as 0-100 for the dot meter; undefined when the denominator is 0. */
export function ratioPercent(part, total) {
  if (!total || total <= 0 || typeof part !== 'number') return undefined
  return Math.max(0, Math.min(100, Math.round((part / total) * 100)))
}

/**
 * Segment bar from counts. `counts` is an array of numbers (order = stage order).
 * Tones cycle accent / accent-2 / muted. Returns undefined when everything is 0.
 */
export function segmentsFromCounts(counts) {
  if (!Array.isArray(counts)) return undefined
  const clean = counts.map((n) => (Number.isFinite(n) && n > 0 ? n : 0))
  if (clean.every((n) => n === 0)) return undefined
  const tones = ['accent', 'accent-2', 'muted']
  return clean.filter((n) => n > 0).map((value, i) => ({ value, tone: tones[Math.min(i, tones.length - 1)] }))
}
