'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Trash2 } from 'lucide-react'
import { customersApi, itemsApi, invoicesApi, settingsApi } from '../lib/api'
import { computeTotals, money, today, addDays } from '../lib/format'
import { Button, Card, ErrorNote, Field, inputCls } from './ui'

const blankLine = (taxRate = 0) => ({ description: '', quantity: 1, rate: 0, taxRate, hsnSac: '' })

/** Create or edit an invoice. `invoice` is the existing record when editing. */
export default function InvoiceForm({ invoice }) {
  const router = useRouter()
  const editing = Boolean(invoice?.id)
  const [customers, setCustomers] = useState([])
  const [items, setItems] = useState([])
  const [settings, setSettings] = useState(null)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [f, setF] = useState(() => invoice ? {
    ...invoice, lineItems: Array.isArray(invoice.lineItems) && invoice.lineItems.length ? invoice.lineItems : [blankLine(invoice.taxRate || 0)],
  } : {
    documentType: 'INVOICE', status: 'DRAFT', invoiceDate: today(), dueDate: addDays(today(), 15), currency: 'INR',
    taxRate: 18, taxLabel: 'GST', discount: 0, lineItems: [blankLine(18)], billToName: '', billToCompany: '', billToEmail: '', billToPhone: '', billToAddress: '', billToGstin: '', notes: '', termsAndConditions: '',
  })
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))

  useEffect(() => {
    Promise.all([customersApi.list({ 'filters[status]': 'ACTIVE' }), itemsApi.list({ 'filters[status]': 'ACTIVE' }), settingsApi.get().catch(() => null)])
      .then(([c, i, s]) => {
        setCustomers(c.data || []); setItems(i.data || [])
        const st = s?.data
        setSettings(st)
        if (st && !editing) setF((x) => ({
          ...x, currency: st.defaultCurrency || x.currency, taxRate: Number(st.defaultTaxRate ?? x.taxRate), taxLabel: st.defaultTaxLabel || x.taxLabel,
          dueDate: addDays(x.invoiceDate, st.defaultDueDays ?? 15), notes: x.notes || st.defaultNotes || '', termsAndConditions: x.termsAndConditions || st.defaultTerms || '', showSignature: st.showSignature,
          lineItems: x.lineItems.map((l) => ({ ...l, taxRate: Number(st.defaultTaxRate ?? l.taxRate) })),
        }))
      }).catch((e) => setError(e))
  }, [editing])

  const totals = useMemo(() => computeTotals({ lineItems: f.lineItems, taxRate: f.taxRate, discount: f.discount, amountPaid: f.amountPaid }), [f.lineItems, f.taxRate, f.discount, f.amountPaid])

  const pickCustomer = (id) => {
    const c = customers.find((x) => String(x.id) === String(id))
    if (!c) return
    setF((x) => ({ ...x, billToName: c.name || '', billToCompany: c.company || '', billToEmail: c.email || '', billToPhone: c.phone || '', billToAddress: c.billingAddress || '', billToGstin: c.gstin || '', currency: c.currency || x.currency, dueDate: addDays(x.invoiceDate, c.paymentTermsDays ?? 15) }))
  }
  const setLine = (i, patch) => setF((x) => ({ ...x, lineItems: x.lineItems.map((l, j) => (j === i ? { ...l, ...patch } : l)) }))
  const pickItem = (i, id) => {
    const it = items.find((x) => String(x.id) === String(id))
    if (it) setLine(i, { description: it.name, rate: Number(it.rate || 0), taxRate: Number(it.taxRate || 0), hsnSac: it.hsnSac || '' })
  }

  async function save(send = false) {
    setError(null)
    if (!f.billToName && !f.billToCompany) return setError(new Error('Choose or enter a customer'))
    const lines = f.lineItems.filter((l) => l.description || Number(l.rate))
    if (!lines.length) return setError(new Error('Add at least one line item'))
    setSaving(true)
    try {
      const body = {
        documentType: f.documentType, invoiceDate: f.invoiceDate, dueDate: f.dueDate, currency: f.currency, taxRate: Number(f.taxRate || 0), taxLabel: f.taxLabel, discount: Number(f.discount || 0),
        lineItems: lines.map((l) => ({ ...l, quantity: Number(l.quantity || 0), rate: Number(l.rate || 0), taxRate: Number(l.taxRate || 0) })),
        billToName: f.billToName, billToCompany: f.billToCompany, billToEmail: f.billToEmail, billToPhone: f.billToPhone, billToAddress: f.billToAddress, billToGstin: f.billToGstin,
        notes: f.notes, termsAndConditions: f.termsAndConditions, showSignature: Boolean(f.showSignature),
        fromOrgName: settings?.businessName || f.fromOrgName, fromOrgAddress: settings?.businessAddress || f.fromOrgAddress, fromOrgEmail: settings?.businessEmail || f.fromOrgEmail,
        fromOrgPhone: settings?.businessPhone || f.fromOrgPhone, fromOrgGstin: settings?.gstin || f.fromOrgGstin, fromOrgLogo: settings?.logoUrl || f.fromOrgLogo,
      }
      if (f.invoiceNumber) body.invoiceNumber = f.invoiceNumber
      const saved = editing ? await invoicesApi.update(invoice.id, body) : await invoicesApi.create(body)
      const id = saved.data.id
      if (send) await invoicesApi.send(id)
      router.push(`/invoices/${id}`)
    } catch (e) { setError(e); setSaving(false) }
  }

  const cur = f.currency || 'INR'
  return (
    <div className="space-y-5">
      <ErrorNote error={error} />
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold">Bill to</h2>
          <div className="mb-3">
            <Field label="Pick a saved customer">
              <select className={inputCls} defaultValue="" onChange={(e) => pickCustomer(e.target.value)}>
                <option value="">Select customer…</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.company || c.name}{c.company && c.name ? ` — ${c.name}` : ''}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Contact name"><input className={inputCls} value={f.billToName || ''} onChange={(e) => set('billToName', e.target.value)} /></Field>
            <Field label="Company"><input className={inputCls} value={f.billToCompany || ''} onChange={(e) => set('billToCompany', e.target.value)} /></Field>
            <Field label="Email"><input type="email" className={inputCls} value={f.billToEmail || ''} onChange={(e) => set('billToEmail', e.target.value)} /></Field>
            <Field label="GSTIN"><input className={inputCls} value={f.billToGstin || ''} onChange={(e) => set('billToGstin', e.target.value)} /></Field>
            <div className="col-span-2"><Field label="Address"><textarea rows={2} className={inputCls} value={f.billToAddress || ''} onChange={(e) => set('billToAddress', e.target.value)} /></Field></div>
          </div>
        </Card>
        <Card>
          <h2 className="mb-3 text-sm font-semibold">Details</h2>
          <div className="space-y-3">
            <Field label="Document"><select className={inputCls} value={f.documentType} onChange={(e) => set('documentType', e.target.value)}>{['INVOICE', 'PROFORMA_INVOICE', 'CREDIT_NOTE'].map((d) => <option key={d} value={d}>{d.replace('_', ' ')}</option>)}</select></Field>
            <Field label="Invoice date"><input type="date" className={inputCls} value={f.invoiceDate || ''} onChange={(e) => set('invoiceDate', e.target.value)} /></Field>
            <Field label="Due date"><input type="date" className={inputCls} value={f.dueDate || ''} onChange={(e) => set('dueDate', e.target.value)} /></Field>
            <Field label="Currency"><input className={inputCls} value={f.currency || ''} onChange={(e) => set('currency', e.target.value.toUpperCase())} /></Field>
          </div>
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold">Line items</h2>
        <div className="space-y-2">
          <div className="hidden grid-cols-12 gap-2 text-xs uppercase tracking-wide text-ink-3 md:grid"><span className="col-span-5">Description</span><span className="col-span-2">HSN/SAC</span><span>Qty</span><span className="col-span-2">Rate</span><span>Tax %</span><span /></div>
          {f.lineItems.map((l, i) => (
            <div key={i} className="grid grid-cols-12 items-center gap-2">
              <div className="col-span-12 md:col-span-5">
                <input className={inputCls} placeholder="Description" value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} aria-label="Description" />
                {items.length > 0 && <select className="mt-1 w-full bg-transparent text-xs text-ink-3" value="" onChange={(e) => pickItem(i, e.target.value)} aria-label="Fill from item"><option value="">Fill from saved item…</option>{items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}</select>}
              </div>
              <input className={`${inputCls} col-span-4 md:col-span-2`} placeholder="HSN/SAC" value={l.hsnSac || ''} onChange={(e) => setLine(i, { hsnSac: e.target.value })} aria-label="HSN or SAC" />
              <input type="number" min="0" step="any" className={`${inputCls} col-span-2 md:col-span-1`} value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} aria-label="Quantity" />
              <input type="number" min="0" step="any" className={`${inputCls} col-span-3 md:col-span-2`} value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value })} aria-label="Rate" />
              <input type="number" min="0" step="any" className={`${inputCls} col-span-2 md:col-span-1`} value={l.taxRate} onChange={(e) => setLine(i, { taxRate: e.target.value })} aria-label="Tax percent" />
              <button type="button" aria-label="Remove line" disabled={f.lineItems.length === 1} onClick={() => setF((x) => ({ ...x, lineItems: x.lineItems.filter((_, j) => j !== i) }))} className="col-span-1 justify-self-end rounded p-2 text-ink-3 hover:text-red-600 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
        <Button variant="secondary" className="mt-3" onClick={() => setF((x) => ({ ...x, lineItems: [...x.lineItems, blankLine(Number(x.taxRate || 0))] }))}><Plus className="h-4 w-4" />Add line</Button>
        <div className="mt-5 flex justify-end">
          <dl className="w-full max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-ink-3">Subtotal</dt><dd>{money(totals.subtotal, cur)}</dd></div>
            <div className="flex items-center justify-between gap-3"><dt className="text-ink-3">Discount</dt><dd><input type="number" min="0" step="any" className={`${inputCls} w-28 text-right`} value={f.discount} onChange={(e) => set('discount', e.target.value)} aria-label="Discount amount" /></dd></div>
            <div className="flex justify-between"><dt className="text-ink-3">{f.taxLabel || 'Tax'}</dt><dd>{money(totals.tax, cur)}</dd></div>
            <div className="flex justify-between border-t border-line pt-2 text-base font-semibold"><dt>Total</dt><dd>{money(totals.total, cur)}</dd></div>
          </dl>
        </div>
      </Card>

      <Card>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Notes"><textarea rows={3} className={inputCls} value={f.notes || ''} onChange={(e) => set('notes', e.target.value)} /></Field>
          <Field label="Terms and conditions"><textarea rows={3} className={inputCls} value={f.termsAndConditions || ''} onChange={(e) => set('termsAndConditions', e.target.value)} /></Field>
        </div>
      </Card>

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => router.back()}>Cancel</Button>
        <Button variant="secondary" disabled={saving} onClick={() => save(false)}>{editing ? 'Save changes' : 'Save draft'}</Button>
        {!editing && <Button disabled={saving || !f.billToEmail} onClick={() => save(true)} title={f.billToEmail ? '' : 'Add a customer email to send'}>Save and send</Button>}
      </div>
    </div>
  )
}
