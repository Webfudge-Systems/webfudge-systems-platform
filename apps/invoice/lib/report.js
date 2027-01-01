import { INVOICE_STATUS_OPTIONS, PAYMENT_METHODS, billingToday, changeOf, daysBetween, draftFromInvoice, draftTotals, perDay, reportSteps, stepOf, sumDays, trendPoints } from '@webfudge/ui'
import { axisMoney, daysLate, isLate, isLive, isOpen, mainCurrency, many, shortMoney, statusOf, sumOf, whoOf } from './format'

const AGES = [
  { label: 'Not due yet', test: (d) => d <= 0 },
  { label: '1 to 30 days late', test: (d) => d >= 1 && d <= 30 },
  { label: '31 to 60 days late', test: (d) => d >= 31 && d <= 60 },
  { label: 'Over 60 days late', test: (d) => d > 60 },
]
// Proforma invoices and receipts carry no tax of their own; a credit note takes tax back.
const TAX_SIGN = { INVOICE: 1, CREDIT_NOTE: -1 }
const cents = (n) => Math.round(n * 100) / 100
const day = (v) => String(v || '').slice(0, 10)

/** The day of the first invoice or payment, for the "Maximum" period. */
export const firstDay = ({ invoices, payments }) => [...invoices.map((i) => day(i.invoiceDate)), ...payments.map((p) => day(p.paidOn))].filter(Boolean).sort()[0] || billingToday()

/** Everything the Reports page shows and exports, for one period and the main currency. */
export function buildReport({ invoices, payments }, range) {
  const currency = mainCurrency(invoices)
  const money = (v) => shortMoney(cents(v || 0), currency)
  const inMain = (x) => (x?.currency || 'INR') === currency
  const mine = invoices.filter(inMain)
  const live = mine.filter(isLive)
  const paid = payments.filter((p) => inMain(p.invoice))
  const within = (d, period = range) => Boolean(d) && d >= period.from && d <= period.to

  const daily = {
    billed: perDay(live, (i) => i.invoiceDate, (i) => i.total),
    received: perDay(paid, (p) => p.paidOn, (p) => p.amount),
  }
  const taxed = mine
    .filter((i) => TAX_SIGN[i.documentType || 'INVOICE'] && !['DRAFT', 'CANCELLED'].includes(i.status) && i.invoiceDate)
    .map((i) => { const t = draftTotals(draftFromInvoice(i)); const s = TAX_SIGN[i.documentType || 'INVOICE']; return { day: day(i.invoiceDate), net: s * (t.subtotal - t.discount), tax: s * t.tax, total: s * t.total } })
  daily.tax = perDay(taxed, (t) => t.day, (t) => t.tax)

  const total = (key) => sumDays(daily[key], range)
  const before = (key) => (range.before ? sumDays(daily[key], range.before) : null)
  const measure = (value, label) => ({ value, label, total: total(value), before: before(value), points: trendPoints(daily[value], range), format: money, axisFormat: (v) => axisMoney(v, currency) })
  const measures = [measure('billed', 'Billed'), measure('received', 'Received')]

  // What happened to the invoices dated in this period.
  const billed = live.filter((i) => within(day(i.invoiceDate)))
  const due = Object.fromEntries(billed.map((i) => [i.id, day(i.dueDate)]))
  const billedTotal = sumOf(billed, (i) => i.total)
  const collected = Math.max(0, billedTotal - sumOf(billed, (i) => i.balanceDue))
  const onTime = Math.min(collected, sumOf(paid.filter((p) => p.invoice?.id in due && (!due[p.invoice.id] || day(p.paidOn) <= due[p.invoice.id])), (p) => p.amount))
  const settled = {}
  for (const p of paid) if (p.invoice?.invoiceDate && p.invoice.status === 'PAID') settled[p.invoice.id] = { from: day(p.invoice.invoiceDate), to: [settled[p.invoice.id]?.to || '', day(p.paidOn)].sort()[1] }
  const waits = Object.values(settled).filter((s) => within(s.to)).map((s) => Math.max(0, daysBetween(s.from, s.to)))
  const wait = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null

  const open = mine.filter(isOpen)
  const late = open.filter(isLate)
  const owed = sumOf(open, (i) => i.balanceDue)
  const people = {}
  const person = (name) => (people[name] ||= { id: name, name, invoices: 0, billed: 0, received: 0, open: 0, late: 0 })
  for (const i of billed) { const c = person(whoOf(i)); c.invoices += 1; c.billed += Number(i.total) || 0 }
  for (const p of paid) if (within(day(p.paidOn))) person(p.invoice ? whoOf(p.invoice) : 'Deleted invoice').received += Number(p.amount) || 0
  for (const i of open) { const c = person(whoOf(i)); c.open += Number(i.balanceDue) || 0; if (isLate(i)) c.late += Number(i.balanceDue) || 0 }
  const customers = Object.values(people).sort((a, b) => b.billed - a.billed || b.open - a.open)
  const owes = customers.filter((c) => c.open > 0).sort((a, b) => b.open - a.open)

  const byMethod = {}
  for (const p of paid) if (within(day(p.paidOn))) { const m = (byMethod[p.method || 'OTHER'] ||= { id: p.method || 'OTHER', label: PAYMENT_METHODS[p.method] || 'Other', count: 0, total: 0 }); m.count += 1; m.total += Number(p.amount) || 0 }
  const methods = Object.values(byMethod).sort((a, b) => b.total - a.total)
  const ages = AGES.map((a) => { const list = open.filter((i) => a.test(daysLate(i))); return { id: a.label, label: a.label, count: list.length, total: sumOf(list, (i) => i.balanceDue) } })

  const tax = reportSteps(range.from, range.to, 'month')
    .map((m) => { const list = taxed.filter((t) => within(t.day, m)); return { id: m.from, month: m.long, count: list.length, net: cents(sumOf(list, (t) => t.net)), tax: cents(sumOf(list, (t) => t.tax)), total: cents(sumOf(list, (t) => t.total)) } })
    .filter((m) => m.count).reverse()

  const cash = (key, label, extra) => ({ key, label, type: 'money', currency, ...extra })
  const sections = {
    customers: {
      title: 'Customers', hint: 'Billed and received in this period. Still to pay is as of today.', rows: customers,
      columns: [{ key: 'name', label: 'Customer' }, { key: 'invoices', label: 'Invoices', type: 'number' }, cash('billed', 'Billed', { strong: true }), cash('received', 'Received'), cash('open', 'Still to pay'), cash('late', 'Of that, late')],
    },
    tax: {
      title: 'Tax by month', hint: 'By invoice date, paid or not. Credit notes are taken off.', rows: tax,
      columns: [{ key: 'month', label: 'Month', sortValue: (r) => r.id }, cash('net', 'Before tax'), cash('tax', 'Tax', { strong: true }), cash('total', 'Total')],
    },
    ages: { title: 'How late the money is', rows: ages.filter((a) => a.count), columns: [{ key: 'label', label: 'How late' }, { key: 'count', label: 'Invoices', type: 'number' }, cash('total', 'Still to pay')] },
    methods: { title: 'How customers paid', rows: methods, columns: [{ key: 'label', label: 'Paid by' }, { key: 'count', label: 'Payments', type: 'number' }, cash('total', 'Received')] },
    invoices: {
      title: 'Invoices', pdf: false, rows: billed,
      columns: [{ key: 'invoiceNumber', label: 'Invoice' }, { key: 'invoiceDate', label: 'Date', type: 'date' }, { key: 'dueDate', label: 'Due', type: 'date' }, { key: 'who', label: 'Customer', value: whoOf }, { key: 'billToGstin', label: 'GSTIN' }, { key: 'status', label: 'Status', value: (i) => INVOICE_STATUS_OPTIONS.find((s) => s.value === statusOf(i))?.label || i.status }, cash('total', 'Total'), cash('balanceDue', 'Still to pay')],
    },
    payments: {
      title: 'Payments', pdf: false, rows: paid.filter((p) => within(day(p.paidOn))),
      columns: [{ key: 'paidOn', label: 'Date', type: 'date' }, { key: 'number', label: 'Invoice', value: (p) => p.invoice?.invoiceNumber }, { key: 'who', label: 'Customer', value: (p) => (p.invoice ? whoOf(p.invoice) : '') }, { key: 'method', label: 'Paid by', value: (p) => PAYMENT_METHODS[p.method] || p.method }, { key: 'reference', label: 'Reference' }, cash('amount', 'Amount')],
    },
  }

  const kpis = [
    { title: 'Billed', value: money(measures[0].total), ...changeOf(measures[0].total, measures[0].before), subtitle: many(billed.length, 'invoice'), trend: measures[0].points.map((p) => p.value) },
    { title: 'Received', value: money(measures[1].total), ...changeOf(measures[1].total, measures[1].before), subtitle: many(sections.payments.rows.length, 'payment'), trend: measures[1].points.map((p) => p.value) },
    { title: 'Tax on invoices', value: money(total('tax')), ...changeOf(total('tax'), before('tax')), subtitle: 'After credit notes', trend: trendPoints(daily.tax, range).map((p) => p.value) },
    { title: 'Still to be paid today', value: money(owed), subtitle: late.length ? `${money(sumOf(late, (i) => i.balanceDue))} is late` : owed ? 'Nothing is late' : 'Everyone has paid', progress: owed ? (sumOf(late, (i) => i.balanceDue) / owed) * 100 : 0, href: '/invoices' },
  ]
  const facts = [
    { label: 'Average invoice', value: billed.length ? money(Math.round(billedTotal / billed.length)) : '–' },
    { label: 'Usual time to get paid', value: wait === null ? '–' : wait ? many(wait, 'day') : 'Same day' },
  ]
  return {
    currency, money, measures, kpis, facts, sections, ages, methods, owes, others: invoices.length - mine.length,
    flow: [{ label: 'Billed', value: billedTotal }, { label: 'Paid so far', value: collected }, { label: 'Paid on time', value: onTime }].map((s) => ({ ...s, text: axisMoney(s.value, currency) })),
    file: {
      title: 'Billing report',
      period: range.text,
      figures: [...kpis.map((k) => ({ label: k.title, value: k.value })), ...facts],
      chart: { title: `Billed by ${stepOf(range.from, range.to)}`, points: measures[0].points.map((p) => ({ label: p.label, value: p.value, text: axisMoney(p.value, currency) })) },
      sections: [sections.customers, sections.tax, sections.ages, sections.methods, sections.invoices, sections.payments],
    },
  }
}
