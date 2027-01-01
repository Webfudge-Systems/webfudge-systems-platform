import { billingDate, billingMoney, billingToday, daysBetween } from '@webfudge/ui'

const num = (v) => Number(v) || 0
export const sumOf = (list, pick) => list.reduce((n, x) => n + num(pick(x)), 0)

export const whoOf = (i) => i?.billToCompany || i?.billToName || 'No customer'

/** Real, sent invoices: what counts as billed. */
export const isLive = (i) => !['DRAFT', 'CANCELLED'].includes(i.status) && i.documentType !== 'CREDIT_NOTE'
export const isOpen = (i) => isLive(i) && num(i.balanceDue) > 0
export const daysLate = (i) => (i.dueDate ? daysBetween(i.dueDate, billingToday()) : 0)
export const isLate = (i) => isOpen(i) && daysLate(i) > 0
/** A partly paid invoice past its date is late first, the same as on its own page. */
export const statusOf = (i) => (isLate(i) ? 'OVERDUE' : i.status)

/** "₹12,000", or "₹12,000 + $300": different currencies are never added together. */
export function moneyOf(list, pick, currencyOf = (x) => x.currency) {
  const by = new Map()
  for (const x of list) {
    const cur = currencyOf(x) || 'INR'
    by.set(cur, (by.get(cur) || 0) + num(pick(x)))
  }
  const parts = [...by].filter(([, v]) => v).sort((a, b) => b[1] - a[1])
  return parts.length ? parts.map(([cur, v]) => shortMoney(v, cur)).join(' + ') : shortMoney(0, by.keys().next().value)
}
/** Without the ".00" of a round amount. */
export const shortMoney = (v, cur) => billingMoney(v, cur, Number.isInteger(Math.round(num(v) * 100) / 100) ? 0 : 2)

/** For axis labels: ₹45k, ₹1.5L, ₹2Cr. */
export function axisMoney(v, cur = 'INR') {
  const symbol = billingMoney(0, cur, 0).replace(/[\d\s]/g, '')
  const steps = cur === 'INR' ? [[1e7, 'Cr'], [1e5, 'L'], [1e3, 'k']] : [[1e9, 'B'], [1e6, 'M'], [1e3, 'k']]
  const [size, unit] = steps.find(([n]) => v >= n) || [1, '']
  return `${symbol}${Math.round((v / size) * 10) / 10}${unit}`
}

/** The currency most invoices use; charts show only this one. */
export function mainCurrency(list, fallback = 'INR') {
  const count = {}
  for (const i of list) count[i.currency || 'INR'] = (count[i.currency || 'INR'] || 0) + 1
  return Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] || fallback
}

export const monthName = (key, long = false) => new Date(`${key}-01T00:00:00`).toLocaleDateString('en-IN', long ? { month: 'long', year: 'numeric' } : { month: 'short' })
/** The last `n` months as 'YYYY-MM', oldest first. */
export function lastMonths(n) {
  const [y, m] = billingToday().split('-').map(Number)
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - n + i, 1)).toISOString().slice(0, 7))
}
/** { 'YYYY-MM': total } */
export function byMonth(list, dateOf, pick) {
  const out = {}
  for (const x of list) {
    const m = String(dateOf(x) || '').slice(0, 7)
    if (m) out[m] = (out[m] || 0) + num(pick(x))
  }
  return out
}

const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'}`
/** "Every month on the 1st" */
export function repeatWords(frequency, date) {
  const d = new Date(`${String(date || billingToday()).slice(0, 10)}T00:00:00`)
  if (frequency === 'WEEKLY') return `Every week on ${d.toLocaleDateString('en-IN', { weekday: 'long' })}`
  if (frequency === 'QUARTERLY') return `Every 3 months on the ${nth(d.getDate())}`
  if (frequency === 'YEARLY') return `Every year on ${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
  return `Every month on the ${nth(d.getDate())}`
}
/** "1 Feb", with the year only when it is another one. */
export const shortDate = (v) => billingDate(v).replace(` ${billingToday().slice(0, 4)}`, '')

/** "1 invoice", "3 invoices" */
export const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

export const WHEN = [{ value: 'month', label: 'This month' }, { value: 'last', label: 'Last month' }, { value: 'year', label: 'This financial year' }, { value: 'dates', label: 'Choose dates' }]
/** [from, to] as dates; the financial year starts on 1 April. */
export function rangeOf({ when, from, to }) {
  const today = billingToday()
  const [last, now] = lastMonths(2)
  if (when === 'month') return [`${now}-01`, `${now}-31`]
  if (when === 'last') return [`${last}-01`, `${last}-31`]
  if (when === 'year') return [`${Number(today.slice(0, 4)) - (today.slice(5, 7) < '04' ? 1 : 0)}-04-01`, '']
  return when === 'dates' ? [from, to] : ['', '']
}
