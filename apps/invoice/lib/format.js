export function money(value, currency = 'INR') {
  const n = Number(value || 0)
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n)
  } catch {
    return `${currency} ${n.toFixed(2)}`
  }
}

export function fmtDate(value) {
  if (!value) return '—'
  const d = new Date(String(value).length <= 10 ? `${value}T00:00:00` : value)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export const today = () => new Date().toISOString().slice(0, 10)
export const addDays = (date, days) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + Number(days || 0))
  return d.toISOString().slice(0, 10)
}

/** [label, Badge variant] per invoice status. */
export const INVOICE_STATUS = {
  DRAFT: ['Draft', 'default'],
  SENT: ['Sent', 'info'],
  PARTIAL: ['Partly paid', 'warning'],
  PAID: ['Paid', 'success'],
  OVERDUE: ['Overdue', 'danger'],
  CANCELLED: ['Cancelled', 'default'],
}
export const STATUS_LABEL = { DRAFT: 'Draft', SENT: 'Sent', PARTIAL: 'Partly paid', PAID: 'Paid', OVERDUE: 'Overdue', CANCELLED: 'Cancelled' }

/** Same math as the API (apps/backend/src/utils/invoice-math.js), for live totals in the form. */
export function computeTotals({ lineItems = [], taxRate = 0, discount = 0, amountPaid = 0 }) {
  let subtotal = 0
  let tax = 0
  for (const l of lineItems) {
    const amount = Number(l.quantity || 0) * Number(l.rate || 0)
    subtotal += amount
    tax += amount * (Number(l.taxRate ?? taxRate ?? 0) / 100)
  }
  const disc = Math.min(Number(discount || 0), subtotal)
  const taxAfter = subtotal > 0 ? tax * ((subtotal - disc) / subtotal) : 0
  const total = Math.round((subtotal - disc + taxAfter) * 100) / 100
  const paid = Number(amountPaid || 0)
  return { subtotal: Math.round(subtotal * 100) / 100, tax: Math.round(taxAfter * 100) / 100, total, balanceDue: Math.max(Math.round((total - paid) * 100) / 100, 0) }
}

export function formatInvoiceNumber(prefix, counter, pad = 4) {
  return `${prefix || 'INV-'}${String(counter || 1).padStart(pad, '0')}`
}
