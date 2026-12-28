'use client'

import { useEffect, useMemo, useState } from 'react'
import { Button, FormSectionCard, Input, Select, SelectField, Textarea } from '@webfudge/ui'
import { useRouter } from 'next/navigation'
import { Plus, Trash2 } from 'lucide-react'
import { customersApi, itemsApi, invoicesApi, settingsApi } from '../lib/api'
import { computeTotals, money, today, addDays } from '../lib/format'
import { Notice, RowAction } from './shared'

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
  const bind = (k) => ({ value: f[k] || '', onChange: (e) => set(k, e.target.value) })
  return (
    <div className="space-y-6">
      <Notice error={error} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <FormSectionCard title="Bill to" description="Pick a saved customer or type the details." cardClassName="lg:col-span-2">
          <div className="space-y-4">
            <SelectField label="Saved customer" defaultValue="" onChange={(e) => pickCustomer(e.target.value)} placeholder="Select customer…">
              <option value="">Select customer…</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.company || c.name}{c.company && c.name ? ` — ${c.name}` : ''}</option>)}
            </SelectField>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input label="Contact name" {...bind('billToName')} />
              <Input label="Company" {...bind('billToCompany')} />
              <Input label="Email" type="email" {...bind('billToEmail')} />
              <Input label="GSTIN" {...bind('billToGstin')} />
              <div className="sm:col-span-2"><Textarea label="Address" rows={2} {...bind('billToAddress')} /></div>
            </div>
          </div>
        </FormSectionCard>
        <FormSectionCard title="Details" description="Type, dates and currency.">
          <div className="space-y-4">
            <Select label="Document" value={f.documentType} onChange={(v) => set('documentType', v)} options={['INVOICE', 'PROFORMA_INVOICE', 'CREDIT_NOTE'].map((d) => ({ value: d, label: d.replace('_', ' ') }))} allowEmpty={false} />
            <Input label="Invoice date" type="date" {...bind('invoiceDate')} />
            <Input label="Due date" type="date" {...bind('dueDate')} />
            <Input label="Currency" value={f.currency || ''} onChange={(e) => set('currency', e.target.value.toUpperCase())} />
          </div>
        </FormSectionCard>
      </div>

      <FormSectionCard title="Line items" description="What you are billing for. Tax is worked out per line.">
        <div className="space-y-3">
          <div className="hidden grid-cols-12 gap-3 text-xs font-medium text-ink-2 md:grid"><span className="col-span-4">Description</span><span className="col-span-2">HSN/SAC</span><span className="col-span-1">Qty</span><span className="col-span-2">Rate</span><span className="col-span-2">Tax %</span><span /></div>
          {f.lineItems.map((l, i) => (
            <div key={i} className="grid grid-cols-12 items-start gap-3">
              <div className="col-span-12 space-y-2 md:col-span-4">
                <Input placeholder="Description" value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} aria-label="Description" />
                {items.length > 0 && <Select value="" onChange={(v) => pickItem(i, v)} options={items.map((it) => ({ value: it.id, label: it.name }))} placeholder="Fill from saved item…" aria-label="Fill from item" />}
              </div>
              <Input containerClassName="col-span-6 md:col-span-2" placeholder="HSN/SAC" value={l.hsnSac || ''} onChange={(e) => setLine(i, { hsnSac: e.target.value })} aria-label="HSN or SAC" />
              <Input containerClassName="col-span-3 md:col-span-1" type="number" min="0" step="any" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} aria-label="Quantity" />
              <Input containerClassName="col-span-3 md:col-span-2" type="number" min="0" step="any" value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value })} aria-label="Rate" />
              <Input containerClassName="col-span-6 md:col-span-2" type="number" min="0" step="any" value={l.taxRate} onChange={(e) => setLine(i, { taxRate: e.target.value })} aria-label="Tax percent" />
              <div className="col-span-6 flex justify-end md:col-span-1">
                <RowAction label="Remove line" icon={Trash2} danger disabled={f.lineItems.length === 1} onClick={() => setF((x) => ({ ...x, lineItems: x.lineItems.filter((_, j) => j !== i) }))} />
              </div>
            </div>
          ))}
        </div>
        <Button variant="secondary" rounded="pill" className="mt-4" onClick={() => setF((x) => ({ ...x, lineItems: [...x.lineItems, blankLine(Number(x.taxRate || 0))] }))}><Plus className="h-4 w-4" />Add line</Button>
        <div className="mt-6 flex justify-end">
          <dl className="w-full max-w-xs space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-ink-2">Subtotal</dt><dd className="tabular-nums">{money(totals.subtotal, cur)}</dd></div>
            <div className="flex items-center justify-between gap-3"><dt className="text-ink-2">Discount</dt><dd><Input containerClassName="w-32" type="number" min="0" step="any" className="text-right" value={f.discount} onChange={(e) => set('discount', e.target.value)} aria-label="Discount amount" /></dd></div>
            <div className="flex justify-between"><dt className="text-ink-2">{f.taxLabel || 'Tax'}</dt><dd className="tabular-nums">{money(totals.tax, cur)}</dd></div>
            <div className="flex justify-between border-t border-line pt-3 text-base font-semibold text-ink"><dt>Total</dt><dd className="tabular-nums">{money(totals.total, cur)}</dd></div>
          </dl>
        </div>
      </FormSectionCard>

      <FormSectionCard title="Notes and terms" description="Printed at the bottom of the invoice.">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Textarea label="Notes" rows={3} {...bind('notes')} />
          <Textarea label="Terms and conditions" rows={3} {...bind('termsAndConditions')} />
        </div>
      </FormSectionCard>

      <div className="flex justify-end gap-2">
        <Button variant="secondary" rounded="pill" onClick={() => router.back()}>Cancel</Button>
        {editing ? (
          <Button rounded="pill" disabled={saving} onClick={() => save(false)}>Save changes</Button>
        ) : (
          <>
            <Button variant="secondary" rounded="pill" disabled={saving} onClick={() => save(false)}>Save draft</Button>
            <Button rounded="pill" disabled={saving || !f.billToEmail} onClick={() => save(true)} title={f.billToEmail ? '' : 'Add a customer email to send'}>Save and send</Button>
          </>
        )}
      </div>
    </div>
  )
}
