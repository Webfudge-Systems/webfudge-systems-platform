import { billingDate, billingMoney } from '../Billing/billing'

/**
 * Report columns are { key, label, type, value?, render?, currency?, strong?, sortable? }.
 * `pdf: false` leaves a column out of the PDF, where the paper is narrow; `page: false` leaves it out of the page.
 * `type` (text, money, number, percent, hours, date) decides how the value looks on the page, in the PDF and in Excel.
 */
export const rawValue = (col, row) => (col.value ? col.value(row) : row[col.key])

const plain = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
export const reportMoney = (v, currency = 'INR') => billingMoney(v, currency, Number.isInteger(Math.round((Number(v) || 0) * 100) / 100) ? 0 : 2)

/** plural(3, 'task') is "3 tasks"; words that do more than add an s pass both: plural(3, 'person', 'people'). */
export const plural = (n, word, many = `${word}s`) => `${new Intl.NumberFormat('en-IN').format(n)} ${n === 1 ? word : many}`

export function cellText(col, row) {
  const v = rawValue(col, row)
  if (v === null || v === undefined || v === '') return '–'
  if (col.type === 'money') return reportMoney(v, col.currency || row.currency)
  if (col.type === 'percent') return `${Math.round(Number(v))}%`
  if (col.type === 'hours') return `${plain.format(Number(v))}h`
  if (col.type === 'number') return plain.format(Number(v))
  if (col.type === 'date') return billingDate(v)
  return String(v)
}

/** For axis labels: ₹45k, ₹1.5L, ₹2Cr. */
export function axisMoney(v, cur = 'INR') {
  const symbol = billingMoney(0, cur, 0).replace(/[\d\s]/g, '')
  const steps = cur === 'INR' ? [[1e7, 'Cr'], [1e5, 'L'], [1e3, 'k']] : [[1e9, 'B'], [1e6, 'M'], [1e3, 'k']]
  const [size, unit] = steps.find(([n]) => v >= n) || [1, '']
  return `${symbol}${Math.round((v / size) * 10) / 10}${unit}`
}
