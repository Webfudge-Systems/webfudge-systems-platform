const loc = 'en-IN'

/** 12.4k, 1.2L style compact numbers (Indian grouping). */
export function compact(n) {
  const v = Number(n) || 0
  if (Math.abs(v) >= 1e7) return `${(v / 1e7).toFixed(1).replace(/\.0$/, '')}Cr`
  if (Math.abs(v) >= 1e5) return `${(v / 1e5).toFixed(1).replace(/\.0$/, '')}L`
  if (Math.abs(v) >= 1e3) return `${(v / 1e3).toFixed(1).replace(/\.0$/, '')}k`
  return String(Math.round(v))
}

export function money(n, currency = 'INR', { short = false } = {}) {
  const v = Number(n) || 0
  const sym = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : `${currency} `
  return short ? `${sym}${compact(v)}` : `${sym}${v.toLocaleString(loc, { maximumFractionDigits: v < 100 ? 2 : 0 })}`
}

export const int = (n) => (Number(n) || 0).toLocaleString(loc)
export const pct = (n, digits = 2) => `${((Number(n) || 0) * 100).toFixed(digits)}%`
export const times = (n) => `${(Number(n) || 0).toFixed(2)}x`

/** { text, type } for a KPI delta against the previous period; null when there is nothing to compare. */
export function delta(now, prev, { inverse = false } = {}) {
  const a = Number(now) || 0
  const b = Number(prev) || 0
  if (!b) return null
  const change = (a - b) / b
  const good = inverse ? change < 0 : change > 0
  return { text: `${change >= 0 ? '+' : ''}${(change * 100).toFixed(1)}%`, type: Math.abs(change) < 0.0005 ? undefined : good ? 'increase' : 'decrease' }
}

export const shortDate = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString(loc, { day: 'numeric', month: 'short' }) : '–')
export const longDate = (d) => (d ? new Date(d).toLocaleString(loc, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '–')

const isoDay = (d) => {
  const x = new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}
export const today = () => isoDay(new Date())

export const RANGES = [
  { value: '7', label: 'Last 7 days' },
  { value: '14', label: 'Last 14 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '60', label: 'Last 60 days' },
  { value: 'custom', label: 'Custom' },
]

export function rangeFor(preset, now = new Date()) {
  const days = Number(preset) || 30
  const to = isoDay(now)
  const from = isoDay(new Date(now.getTime() - (days - 1) * 86400000))
  return { from, to }
}

/** Keeps every nth axis label and blanks the rest, so a 30 or 60 day chart stays readable. */
export function thinLabels(data, key, max = 8) {
  const step = Math.max(1, Math.ceil(data.length / max))
  return data.map((d, i) => ({ ...d, [key]: i % step === 0 ? d[key] : '' }))
}
