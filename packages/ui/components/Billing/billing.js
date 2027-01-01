/**
 * Invoices, quotes and proposals as one thing: a "draft" the editor works on and a "doc" the paper prints.
 * Fudge Grow and Fudge Invoice both use these, so a document looks and adds up the same in either app.
 */

export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28]
export const CURRENCIES = [
  { value: 'INR', label: 'INR, Indian rupee' },
  { value: 'USD', label: 'USD, US dollar' },
  { value: 'EUR', label: 'EUR, Euro' },
  { value: 'GBP', label: 'GBP, British pound' },
  { value: 'AED', label: 'AED, UAE dirham' },
]
export const ACCENTS = ['#F5630F', '#15140F', '#1F4FFF', '#0E7A4D', '#C2362B', '#0F766E']
export const DEFAULT_ACCENT = ACCENTS[0]
export const DEFAULT_TEMPLATE = 'modern'

/** [label, Badge variant] per status, the same words in both apps. */
export const INVOICE_STATUS = {
  DRAFT: ['Draft', 'default'],
  SENT: ['Sent', 'info'],
  PARTIAL: ['Partly paid', 'warning'],
  PAID: ['Paid', 'success'],
  OVERDUE: ['Overdue', 'danger'],
  CANCELLED: ['Cancelled', 'default'],
}
export const QUOTE_STATUS = {
  DRAFT: ['Draft', 'default'],
  PENDING_APPROVAL: ['Needs approval', 'warning'],
  SENT: ['Sent', 'info'],
  ACCEPTED: ['Accepted', 'success'],
  REJECTED: ['Declined', 'danger'],
  EXPIRED: ['Expired', 'default'],
}
export const INVOICE_KINDS = { INVOICE: 'Invoice', PROFORMA_INVOICE: 'Proforma invoice', CREDIT_NOTE: 'Credit note', RECEIPT: 'Receipt' }
export const PAYMENT_METHODS = { BANK_TRANSFER: 'Bank transfer', UPI: 'UPI', CASH: 'Cash', CARD: 'Card', CHEQUE: 'Cheque', OTHER: 'Other' }

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const r2 = (n) => Math.round((num(n) + Number.EPSILON) * 100) / 100
const str = (v) => String(v ?? '').trim()
const has = (v) => v !== undefined && v !== null && v !== ''

export const billingToday = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
export const plusDays = (date, days) => {
  const d = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return ''
  d.setUTCDate(d.getUTCDate() + num(days))
  return d.toISOString().slice(0, 10)
}
/** Whole days from one date to another (negative when `to` is earlier). */
export const daysBetween = (from, to) => Math.round((new Date(`${String(to).slice(0, 10)}T00:00:00Z`) - new Date(`${String(from).slice(0, 10)}T00:00:00Z`)) / 86400000)

export function billingMoney(value, currency = 'INR', digits = 2) {
  const cur = /^[A-Z]{3}$/.test(currency || '') ? currency : 'INR'
  return new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: cur, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(num(value))
}
export function billingDate(value) {
  if (!value) return ''
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00`)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export const isGstin = (v) => /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/i.test(str(v))
const stateOf = (gstin) => (/^\d{2}[A-Z0-9]{13}$/i.test(str(gstin)) ? str(gstin).slice(0, 2) : null)

let seq = 0
export const blankLine = (taxRate = 18) => ({ key: `l${(seq += 1)}`, productId: null, name: '', description: '', hsnSac: '', unit: '', qty: '1', rate: '', discountPct: '', taxRate })

/** Reads a saved line from either app: Grow wrote name/qty/gstRate, Invoice description/quantity/taxRate, quotes unitPrice. */
function readLine(l, fallbackTax) {
  const name = str(l.name) || str(l.description)
  return {
    ...blankLine(),
    productId: l.productId || null,
    name,
    description: str(l.name) ? str(l.description) : '',
    hsnSac: str(l.hsnSac),
    unit: /^nos$/i.test(str(l.unit)) ? '' : str(l.unit),
    qty: String(l.quantity ?? l.qty ?? 1),
    rate: String(l.unitPrice ?? l.rate ?? ''),
    discountPct: l.unitPrice !== undefined && num(l.discountPct) ? String(l.discountPct) : '',
    taxRate: num(has(l.taxRate) ? l.taxRate : has(l.gstRate) ? l.gstRate : fallbackTax),
  }
}

export const lineAmount = (l) => r2(num(l.qty) * num(l.rate) * (1 - Math.min(100, Math.max(0, num(l.discountPct))) / 100))
export const usedLines = (lines) => (lines || []).filter((l) => str(l.name) || num(l.rate))

/** Totals with tax split the Indian way when both GST numbers are known: same state CGST + SGST, otherwise IGST. */
export function draftTotals(d) {
  const lines = usedLines(d.lines)
  const subtotal = r2(lines.reduce((n, l) => n + lineAmount(l), 0))
  const discount = Math.min(num(d.discount), subtotal)
  const keep = subtotal > 0 ? (subtotal - discount) / subtotal : 0
  const byRate = new Map()
  for (const l of lines) if (num(l.taxRate)) byRate.set(num(l.taxRate), (byRate.get(num(l.taxRate)) || 0) + lineAmount(l) * (num(l.taxRate) / 100) * keep)
  const seller = stateOf(d.from?.gstin)
  const buyer = stateOf(d.to?.gstin)
  const known = Boolean(seller && (!d.currency || d.currency === 'INR'))
  const intra = known && (!buyer || buyer === seller)
  const taxes = [...byRate].sort((a, b) => a[0] - b[0]).flatMap(([rate, amount]) => {
    if (intra) return [{ label: `CGST ${rate / 2}%`, amount: r2(amount / 2) }, { label: `SGST ${rate / 2}%`, amount: r2(r2(amount) - r2(amount / 2)) }]
    return [{ label: `${known ? 'IGST' : d.taxLabel || 'GST'} ${rate}%`, amount: r2(amount) }]
  })
  const tax = r2([...byRate.values()].reduce((n, v) => n + v, 0))
  const total = r2(subtotal - discount + tax)
  const paid = num(d.paid)
  return { subtotal, discount, taxes, tax, total, paid, balance: r2(Math.max(total - paid, 0)) }
}

const fromSettings = (s = {}) => ({
  name: str(s.businessName), address: str(s.businessAddress), email: str(s.businessEmail), phone: str(s.businessPhone), gstin: str(s.gstin), website: str(s.website), logo: str(s.logoUrl),
})
/** Anything the document did not save for itself comes from the business details. */
const fill = (own, base) => Object.fromEntries(Object.keys(base).map((k) => [k, str(own[k]) || base[k]]))

export function newDraft(kind, settings = {}) {
  const date = billingToday()
  const tax = has(settings?.defaultTaxRate) ? num(settings.defaultTaxRate) : 18
  return {
    kind, documentType: kind === 'quote' ? 'QUOTE' : 'INVOICE', number: '', title: '', date, dueDate: plusDays(date, settings?.defaultDueDays ?? 15), currency: settings?.defaultCurrency || 'INR',
    customer: null, clientId: null, to: { name: '', company: '', email: '', phone: '', address: '', gstin: '' }, shipTo: null,
    from: fromSettings(settings || {}), lines: [blankLine(tax)], discount: '', paid: 0, taxLabel: settings?.defaultTaxLabel || 'GST',
    notes: kind === 'quote' ? '' : str(settings?.defaultNotes), terms: kind === 'quote' ? '' : str(settings?.defaultTerms), signature: settings?.showSignature !== false,
    template: settings?.pdfTemplate || DEFAULT_TEMPLATE, accent: settings?.pdfAccent || DEFAULT_ACCENT, defaultTax: tax,
  }
}

const relId = (v) => (v && typeof v === 'object' ? v.id : v) || null

export function draftFromInvoice(i, settings = {}) {
  const base = newDraft('invoice', settings)
  const lines = (Array.isArray(i.lineItems) ? i.lineItems : []).map((l) => readLine(l, i.taxRate))
  return {
    ...base, id: i.id, documentType: i.documentType || 'INVOICE', status: i.status, number: str(i.invoiceNumber), date: i.invoiceDate || '', dueDate: i.dueDate || '', currency: i.currency || 'INR',
    customer: relId(i.customer) ? String(relId(i.customer)) : relId(i.clientAccount) ? `client-${relId(i.clientAccount)}` : null, clientId: relId(i.clientAccount),
    to: { name: str(i.billToName), company: str(i.billToCompany), email: str(i.billToEmail), phone: str(i.billToPhone), address: str(i.billToAddress), gstin: str(i.billToGstin) },
    shipTo: i.sameAsShipTo === false && (str(i.shipToName) || str(i.shipToAddress)) ? { name: str(i.shipToName), address: str(i.shipToAddress) } : null,
    from: fill({ name: i.fromOrgName, address: i.fromOrgAddress, email: i.fromOrgEmail, phone: i.fromOrgPhone, gstin: i.fromOrgGstin, logo: i.fromOrgLogo }, base.from),
    lines: lines.length ? lines : base.lines, discount: num(i.discount) ? String(num(i.discount)) : '', paid: num(i.amountPaid), taxLabel: i.taxLabel && !/cgst|igst/i.test(i.taxLabel) ? i.taxLabel : base.taxLabel,
    notes: str(i.notes), terms: str(i.termsAndConditions), signature: i.showSignature !== false, template: i.pdfTemplate || base.template, accent: i.pdfAccent || base.accent,
  }
}

const orNull = (v) => str(v) || null

/** What the API saves for an invoice. A blank number is left out: the server gives the next one. */
export function invoicePayload(d) {
  return {
    documentType: d.documentType, ...(str(d.number) ? { invoiceNumber: str(d.number) } : {}), invoiceDate: d.date || null, dueDate: d.dueDate || null, currency: d.currency || 'INR',
    customer: d.customer || null, ...(d.customer ? {} : { clientAccount: null }),
    billToName: orNull(d.to.name), billToCompany: orNull(d.to.company), billToEmail: orNull(d.to.email), billToPhone: orNull(d.to.phone), billToAddress: orNull(d.to.address), billToGstin: orNull(d.to.gstin),
    sameAsShipTo: !d.shipTo, shipToName: orNull(d.shipTo?.name), shipToAddress: orNull(d.shipTo?.address),
    fromOrgName: orNull(d.from.name), fromOrgAddress: orNull(d.from.address), fromOrgEmail: orNull(d.from.email), fromOrgPhone: orNull(d.from.phone), fromOrgGstin: orNull(d.from.gstin), fromOrgLogo: orNull(d.from.logo),
    lineItems: usedLines(d.lines).map((l) => ({ productId: l.productId, name: str(l.name), description: str(l.description), hsnSac: str(l.hsnSac), unit: str(l.unit), quantity: num(l.qty), rate: num(l.rate), taxRate: num(l.taxRate) })),
    taxRate: 0, taxLabel: d.taxLabel || 'GST', discount: num(d.discount), notes: orNull(d.notes), termsAndConditions: orNull(d.terms), showSignature: Boolean(d.signature), pdfTemplate: d.template, pdfAccent: d.accent,
  }
}

const list = (v) => (Array.isArray(v) ? v : []).map(str).filter(Boolean)

/** Proposals, statements of work and quotes share one record. A quote has GST lines, the others priced modules. */
export function draftFromQuote(q, settings = {}) {
  const base = newDraft('quote', settings)
  const own = (Array.isArray(q.lineItems) ? q.lineItems : []).map((l) => readLine(l, 0))
  const modules = (Array.isArray(q.modules) ? q.modules : []).filter((m) => str(m.name))
  const lines = own.length ? own : modules.map((m) => ({ ...blankLine(0), name: str(m.name), rate: String(num(m.price)), qty: '1' }))
  return {
    ...base, id: q.id, kind: own.length || q.documentType === 'QUOTE' ? 'quote' : 'proposal', documentType: q.documentType || 'PROPOSAL', status: q.status, number: str(q.proposalNumber), title: str(q.title) || str(q.projectName),
    date: q.date || '', dueDate: q.validUntil || '', currency: q.currency || 'INR', customer: relId(q.clientAccount) ? `client-${relId(q.clientAccount)}` : null, clientId: relId(q.clientAccount), leadId: relId(q.leadCompany),
    to: { name: str(q.clientContactName), company: str(q.clientCompanyName), email: str(q.clientEmail), phone: str(q.clientPhone), address: str(q.clientAddress), gstin: str(q.buyerGstin) },
    from: { ...fill({ name: q.preparedByCompany, email: q.preparedByEmail, phone: q.preparedByPhone, gstin: q.sellerGstin }, base.from), person: str(q.preparedByName) },
    lines: lines.length ? lines : base.lines, notes: str(q.notes), terms: str(q.paymentTerms), template: q.pdfTemplate || base.template, accent: q.pdfAccent || base.accent, priceBookId: q.priceBookId || null,
    proposal: own.length ? null : {
      overview: str(q.projectOverview), modules, milestones: (Array.isArray(q.milestones) ? q.milestones : []).filter((m) => str(m.name)), timeline: str(q.estimatedTimeline),
      assumptions: list(q.assumptions), security: list(q.securityItems), handover: list(q.handoverDeliverables), outOfScope: list(q.outOfScope), warrantyDays: num(q.warrantyDays), acceptance: str(q.acceptanceNotes),
      changeRate: num(q.outOfScopeRate), changeUnit: str(q.outOfScopeRateUnit), taxInfo: str(q.taxInfo),
    },
  }
}

export function quotePayload(d) {
  const company = str(d.to.company) || str(d.to.name)
  return {
    title: str(d.title) || `Quote for ${company}`, documentType: 'QUOTE', creationMode: 'BUILDER', date: d.date || null, validUntil: d.dueDate || null, currency: d.currency || 'INR',
    clientAccount: d.clientId || null, leadCompany: d.leadId || null, clientCompanyName: company, clientContactName: orNull(d.to.name), clientEmail: orNull(d.to.email), clientPhone: orNull(d.to.phone), clientAddress: orNull(d.to.address), buyerGstin: orNull(d.to.gstin)?.toUpperCase() || null,
    preparedByCompany: orNull(d.from.name), preparedByName: orNull(d.from.person), preparedByEmail: orNull(d.from.email), preparedByPhone: orNull(d.from.phone), sellerGstin: orNull(d.from.gstin)?.toUpperCase() || null,
    lineItems: usedLines(d.lines).map((l) => ({ productId: l.productId, name: str(l.name), description: str(l.description), hsnSac: str(l.hsnSac), unit: str(l.unit) || 'Nos', qty: num(l.qty), unitPrice: num(l.rate), discountPct: num(l.discountPct), gstRate: num(l.taxRate) })),
    notes: orNull(d.notes), paymentTerms: orNull(d.terms), priceBookId: d.priceBookId || null, pdfTemplate: d.template, pdfAccent: d.accent,
  }
}

/** Proposals price whole modules; the paper's price table is made from them. */
export const withModules = (d, modules) => ({
  ...d,
  proposal: { ...d.proposal, modules },
  lines: modules.filter((m) => str(m.name) || num(m.price)).map((m, i) => ({ ...blankLine(0), key: `m${i}`, name: str(m.name), rate: String(num(m.price)), qty: '1' })),
})

export function newProposal(settings, type = 'PROPOSAL') {
  return {
    ...newDraft('quote', settings), kind: 'proposal', documentType: type, lines: [], signature: true,
    proposal: {
      overview: '', modules: [{ name: '', price: '', deliverables: '', acceptanceCriteria: '' }], milestones: [], timeline: '', assumptions: [], security: [], handover: [], outOfScope: [], warrantyDays: 30, acceptance: '', changeRate: 0, changeUnit: 'per hour', taxInfo: '',
    },
  }
}

export function proposalPayload(d) {
  const p = d.proposal
  const { lineItems, priceBookId, buyerGstin, sellerGstin, title, ...shared } = quotePayload(d)
  const name = str(d.title) || `Proposal for ${shared.clientCompanyName}`
  return {
    ...shared, title: name, projectName: name, documentType: d.documentType, projectOverview: orNull(p.overview), modules: p.modules.filter((m) => str(m.name)), milestones: p.milestones.filter((m) => str(m.name)),
    estimatedTimeline: orNull(p.timeline), assumptions: list(p.assumptions), securityItems: list(p.security), handoverDeliverables: list(p.handover), outOfScope: list(p.outOfScope),
    outOfScopeRate: num(p.changeRate), outOfScopeRateUnit: orNull(p.changeUnit), warrantyDays: num(p.warrantyDays), acceptanceNotes: orNull(p.acceptance), taxInfo: orNull(p.taxInfo), totalValue: draftTotals(d).total,
  }
}

const DOC_TITLES = { ...INVOICE_KINDS, QUOTE: 'Quote', PROPOSAL: 'Proposal', SOW: 'Statement of work' }

/** The printable document: words and numbers only, no layout. */
export function draftToDoc(d, settings = {}) {
  const t = draftTotals(d)
  const money = (v) => billingMoney(v, d.currency)
  const p = d.proposal
  const sections = p ? [
    str(p.overview) && { title: 'Overview', body: p.overview },
    p.modules.some((m) => str(m.deliverables) || str(m.acceptanceCriteria)) && { title: 'What we will do', items: p.modules.filter((m) => str(m.name)).map((m) => ({ name: str(m.name), body: str(m.deliverables), note: str(m.acceptanceCriteria) && `Done when: ${str(m.acceptanceCriteria)}` })) },
    (p.milestones.some((m) => str(m.name)) || p.timeline) && {
      title: 'Timeline and payments', body: p.timeline,
      table: p.milestones.length ? { head: ['Milestone', 'Share', 'Amount'], rows: p.milestones.filter((m) => str(m.name)).map((m) => [str(m.name), num(m.paymentPercent) ? `${num(m.paymentPercent)}%` : '', num(m.paymentPercent) ? money((t.total * num(m.paymentPercent)) / 100) : '', str(m.description)]) } : null,
    },
    { price: true },
    list(p.assumptions).length && { title: 'Assumptions', list: list(p.assumptions) },
    list(p.security).length && { title: 'Security', list: list(p.security) },
    list(p.handover).length && { title: 'What you receive', list: list(p.handover) },
    (list(p.outOfScope).length || num(p.changeRate)) && { title: 'Not included', list: list(p.outOfScope), body: num(p.changeRate) ? `Extra work is ${money(p.changeRate)} ${p.changeUnit}.`.trim() : '' },
    num(p.warrantyDays) && { title: 'Support', body: `Bug fixes are included for ${p.warrantyDays} days after delivery.` },
    p.acceptance && { title: 'Next steps', body: p.acceptance },
  ].filter(Boolean) : null
  const isInvoice = d.kind === 'invoice'
  return {
    kind: d.kind, title: DOC_TITLES[d.documentType] || 'Invoice', subject: d.kind === 'proposal' || d.kind === 'quote' ? str(d.title) : '', number: str(d.number), date: billingDate(d.date), due: billingDate(d.dueDate), dueLabel: isInvoice ? 'Due date' : 'Valid until', currency: d.currency,
    from: d.from, to: d.to, shipTo: d.shipTo, toLabel: isInvoice ? 'Bill to' : 'Prepared for',
    lines: usedLines(d.lines).map((l) => ({ name: str(l.name) || 'Item', description: str(l.description), code: str(l.hsnSac), unit: str(l.unit), qty: num(l.qty), rate: money(l.rate), off: num(l.discountPct), tax: num(l.taxRate), amount: money(lineAmount(l)) })),
    hasTax: t.tax > 0, totals: [
      ...(t.taxes.length || t.discount ? [{ label: 'Subtotal', value: money(t.subtotal) }] : []),
      ...(t.discount ? [{ label: 'Discount', value: `-${money(t.discount)}` }] : []),
      ...t.taxes.map((x) => ({ label: x.label, value: money(x.amount) })),
      ...(t.paid ? [{ label: 'Total', value: money(t.total) }, { label: 'Paid', value: `-${money(t.paid)}` }] : []),
    ],
    dueText: isInvoice ? (d.documentType === 'CREDIT_NOTE' ? 'Credit' : t.paid ? 'Balance due' : 'Total due') : 'Total', dueValue: money(isInvoice ? t.balance : t.total),
    paidInFull: isInvoice && t.total > 0 && t.balance === 0, notes: str(d.notes), terms: [str(d.terms), p?.taxInfo].filter(Boolean).join('\n'), signature: Boolean(d.signature), person: str(d.from.person), sections,
    payment: isInvoice && d.documentType !== 'CREDIT_NOTE' ? [['Bank', settings?.bankName], ['Account name', settings?.accountName], ['Account no.', settings?.accountNumber], ['IFSC', settings?.ifsc], ['UPI', settings?.upiId]].map(([k, v]) => [k, str(v)]).filter(([, v]) => v) : [],
  }
}

export const invoiceToDoc = (i, settings) => draftToDoc(draftFromInvoice(i, settings), settings)
export const quoteToDoc = (q, settings) => draftToDoc(draftFromQuote(q, settings), settings)

/** Words for the list and the details page: "3 days late", "due in 5 days". */
export function dueNote(invoice) {
  if (!invoice?.dueDate || ['DRAFT', 'PAID', 'CANCELLED'].includes(invoice.status)) return ''
  const n = daysBetween(billingToday(), invoice.dueDate)
  if (n === 0) return 'Due today'
  const days = `${Math.abs(n)} ${Math.abs(n) === 1 ? 'day' : 'days'}`
  return n < 0 ? `${days} late` : `Due in ${days}`
}
