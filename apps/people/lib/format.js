const loc = 'en-IN'

/** Office time zone, set once from GET /people/me so times match the server's register. */
let timeZone = 'Asia/Kolkata'
export const setTimeZone = (z) => { if (z) timeZone = z }

export const money = (n) => `₹${Math.round(Number(n) || 0).toLocaleString(loc)}`
/** ₹28.4L style amounts for KPI cards. */
export function shortMoney(n) {
  const v = Number(n) || 0
  const trim = (x, unit) => `₹${x.toFixed(1).replace(/\.0$/, '')}${unit}`
  if (Math.abs(v) >= 1e7) return trim(v / 1e7, 'Cr')
  if (Math.abs(v) >= 1e5) return trim(v / 1e5, 'L')
  return money(v)
}

export const plural = (n, one, many = `${one}s`) => `${n} ${Number(n) === 1 ? one : many}`

const asDate = (d) => new Date(`${String(d).slice(0, 10)}T00:00:00Z`)
const day = (d, o) => (d ? asDate(d).toLocaleDateString(loc, { ...o, timeZone: 'UTC' }) : '–')
export const shortDate = (d) => day(d, { day: 'numeric', month: 'short' })
export const longDate = (d) => day(d, { day: 'numeric', month: 'short', year: 'numeric' })
export const weekday = (d) => day(d, { weekday: 'short' })
export const monthLabel = (m) => (m ? day(`${m}-01`, { month: 'long', year: 'numeric' }) : '–')
export const dateRange = (from, to) => (!to || from === to ? shortDate(from) : `${shortDate(from)} to ${shortDate(to)}`)

export const time = (at) => (at ? new Date(at).toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit', timeZone }) : '–')
export const dateTime = (at) => (at ? new Date(at).toLocaleString(loc, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone }) : '–')
export const hours = (minutes) => {
  const m = Math.round(Number(minutes) || 0)
  return m ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : '–'
}

export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
export const thisMonth = () => today().slice(0, 7)
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}
export const initials = (name) => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?'

export function downloadCsv(filename, text) {
  const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
