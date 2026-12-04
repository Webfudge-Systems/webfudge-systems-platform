// Pure helpers for the analytics dashboard (C19): date presets, formatting, query building.

export const PRESETS = [
  { key: 'today', label: 'Today', days: 1 },
  { key: '7d', label: '7 days', days: 7 },
  { key: '30d', label: '30 days', days: 30 },
  { key: '90d', label: '90 days', days: 90 },
  { key: 'custom', label: 'Custom' },
]

export const browserTz = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' }
}

const ymd = (d, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
const shift = (s, n) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

/** Inclusive local-day range for a preset, ending today in tz. */
export function presetRange(key, tz = 'UTC', now = new Date()) {
  const p = PRESETS.find((x) => x.key === key)
  const to = ymd(now, tz)
  return { from: shift(to, -((p?.days || 30) - 1)), to }
}

/** null while the custom range is incomplete or invalid, otherwise the query for the API. */
export function buildQuery({ from, to, channelId, agentId, tz }) {
  if (!from || !to || from > to) return null
  return { from, to, tz, channelId: channelId || undefined, agentId: agentId || undefined }
}

export function formatDuration(seconds) {
  if (seconds == null || Number.isNaN(seconds)) return '–'
  const s = Math.round(seconds)
  if (s < 60) return `${s}s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  const rm = m % 60
  if (h < 48) return rm ? `${h}h ${rm}m` : `${h}h`
  return `${Math.round(h / 24)}d`
}

export const formatPct = (r) => (r == null ? '–' : `${Math.round(r * 1000) / 10}%`)

export const isEmptySummary = (s) => !s || s.total === 0
