'use client'

import { useState } from 'react'
import { Select } from '@webfudge/ui'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { Copy, Mail, Pencil, Printer, Trash2, Wallet, XCircle } from 'lucide-react'
import { invoicesApi, paymentsApi } from '../../../lib/api'
import { useApi } from '../../../lib/useApi'
import { money, fmtDate, today } from '../../../lib/format'
import { useInvoiceRole } from '../../../lib/useInvoiceRole'
import { invoiceCan } from '../../../lib/roles'
import { Page, PageHeader, Button, Card, Modal, Field, inputCls, ErrorNote, StatusPill } from '../../../components/ui'

const METHODS = ['BANK_TRANSFER', 'UPI', 'CASH', 'CARD', 'CHEQUE', 'OTHER']

export default function InvoiceDetailPage() {
  const { id } = useParams()
  const router = useRouter()
  const { role } = useInvoiceRole()
  const canPay = invoiceCan(role, 'payments')
  const inv = useApi(() => invoicesApi.get(id), [id])
  const pays = useApi(() => paymentsApi.list({ 'filters[invoice]': id, sort: 'paidOn:desc' }), [id])
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [payOpen, setPayOpen] = useState(false)
  const [pay, setPay] = useState({ amount: '', paidOn: today(), method: 'BANK_TRANSFER', reference: '' })
  const [busy, setBusy] = useState(false)

  const i = inv.data?.data
  const refresh = () => { inv.reload(); pays.reload() }
  const run = async (fn, okMsg) => {
    setBusy(true); setError(null); setNotice(null)
    try { const r = await fn(); if (okMsg) setNotice(okMsg(r)); refresh(); return r } catch (e) { setError(e) } finally { setBusy(false) }
  }

  if (inv.error) return <Page><ErrorNote error={inv.error} /></Page>
  if (!i) return <Page><p className="text-sm text-ink-3">Loading…</p></Page>

  const cur = i.currency || 'INR'
  const lines = Array.isArray(i.lineItems) ? i.lineItems : []
  const open = Number(i.balanceDue) > 0 && !['CANCELLED', 'DRAFT'].includes(i.status)
  return (
    <Page>
      <PageHeader title={i.invoiceNumber} subtitle={`${(i.documentType || 'INVOICE').replace('_', ' ')} · ${i.billToCompany || i.billToName || ''}`}
        actions={<>
          <StatusPill status={i.status} />
          <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" />Print / PDF</Button>
          <Button variant="secondary" disabled={busy} onClick={() => run(() => invoicesApi.duplicate(id), (r) => { router.push(`/invoices/${r.data.id}`); return 'Duplicated' })}><Copy className="h-4 w-4" />Duplicate</Button>
          {i.status !== 'CANCELLED' && <Link href={`/invoices/${id}/edit`}><Button variant="secondary"><Pencil className="h-4 w-4" />Edit</Button></Link>}
          {i.status !== 'CANCELLED' && <Button disabled={busy || !i.billToEmail} title={i.billToEmail ? '' : 'No customer email'} onClick={() => run(() => invoicesApi.send(id), (r) => (r.meta?.email?.mock ? 'Marked as sent (email provider not set up yet, nothing was delivered)' : `Emailed to ${r.meta?.email?.to}`))}><Mail className="h-4 w-4" />{i.status === 'DRAFT' ? 'Send' : 'Resend'}</Button>}
        </>} />
      <ErrorNote error={error} />
      {notice && <p role="status" className="no-print mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}

      <Card className="print-sheet p-8">
        <div className="flex flex-wrap justify-between gap-6">
          <div>
            {i.fromOrgLogo && <img src={i.fromOrgLogo} alt="" className="mb-3 h-12 w-auto" />}
            <p className="text-lg font-semibold">{i.fromOrgName || 'Your business'}</p>
            <p className="whitespace-pre-line text-sm text-ink-2">{i.fromOrgAddress}</p>
            {i.fromOrgGstin && <p className="text-sm text-ink-2">GSTIN {i.fromOrgGstin}</p>}
          </div>
          <div className="text-right text-sm">
            <p className="text-2xl font-semibold tracking-tight">{(i.documentType || 'INVOICE').replace('_', ' ')}</p>
            <p className="text-ink-2">{i.invoiceNumber}</p>
            <p className="mt-2 text-ink-2">Date: {fmtDate(i.invoiceDate)}</p>
            <p className="text-ink-2">Due: {fmtDate(i.dueDate)}</p>
          </div>
        </div>
        <div className="mt-6 text-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-3">Bill to</p>
          <p className="font-medium">{i.billToCompany || i.billToName}</p>
          {i.billToCompany && i.billToName && <p>{i.billToName}</p>}
          <p className="whitespace-pre-line text-ink-2">{i.billToAddress}</p>
          {i.billToGstin && <p className="text-ink-2">GSTIN {i.billToGstin}</p>}
        </div>
        <table className="mt-6 w-full text-left text-sm">
          <thead className="border-b border-line text-xs uppercase tracking-wide text-ink-3"><tr><th className="py-2">Description</th><th>HSN/SAC</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Tax</th><th className="text-right">Amount</th></tr></thead>
          <tbody>{lines.map((l, k) => <tr key={k} className="border-b border-line"><td className="py-2">{l.description}</td><td>{l.hsnSac}</td><td className="text-right">{l.quantity}</td><td className="text-right">{money(l.rate, cur)}</td><td className="text-right">{Number(l.taxRate || 0)}%</td><td className="text-right">{money(Number(l.quantity) * Number(l.rate), cur)}</td></tr>)}</tbody>
        </table>
        <dl className="ml-auto mt-4 w-full max-w-xs space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-ink-3">Subtotal</dt><dd>{money(i.subtotal, cur)}</dd></div>
          {Number(i.discount) > 0 && <div className="flex justify-between"><dt className="text-ink-3">Discount</dt><dd>-{money(i.discount, cur)}</dd></div>}
          <div className="flex justify-between"><dt className="text-ink-3">{i.taxLabel || 'Tax'}</dt><dd>{money(Number(i.total) - Number(i.subtotal) + Number(i.discount || 0), cur)}</dd></div>
          <div className="flex justify-between border-t border-line pt-2 font-semibold"><dt>Total</dt><dd>{money(i.total, cur)}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-3">Paid</dt><dd>{money(i.amountPaid, cur)}</dd></div>
          <div className="flex justify-between text-base font-semibold"><dt>Balance due</dt><dd>{money(i.balanceDue, cur)}</dd></div>
        </dl>
        {(i.notes || i.termsAndConditions) && <div className="mt-6 grid gap-4 border-t border-line pt-4 text-sm md:grid-cols-2">{i.notes && <div><p className="text-xs uppercase text-ink-3">Notes</p><p className="whitespace-pre-line">{i.notes}</p></div>}{i.termsAndConditions && <div><p className="text-xs uppercase text-ink-3">Terms</p><p className="whitespace-pre-line">{i.termsAndConditions}</p></div>}</div>}
      </Card>

      <Card className="no-print mt-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Payments</h2>
          <div className="flex gap-2">
            {canPay && open && <Button onClick={() => { setPay({ amount: String(i.balanceDue), paidOn: today(), method: 'BANK_TRANSFER', reference: '' }); setPayOpen(true) }}><Wallet className="h-4 w-4" />Record payment</Button>}
            {i.status !== 'CANCELLED' && Number(i.amountPaid) === 0 && <Button variant="danger" disabled={busy} onClick={() => { if (window.confirm('Cancel this invoice?')) run(() => invoicesApi.update(id, { status: 'CANCELLED' })) }}><XCircle className="h-4 w-4" />Cancel invoice</Button>}
          </div>
        </div>
        {(pays.data?.data || []).length === 0 ? <p className="text-sm text-ink-3">No payments recorded.</p> : (
          <ul className="divide-y divide-line text-sm dark:divide-neutral-800">
            {pays.data.data.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2">
                <span>{fmtDate(p.paidOn)} · {String(p.method).replace('_', ' ')}{p.reference ? ` · ${p.reference}` : ''}</span>
                <span className="flex items-center gap-3 font-medium">{money(p.amount, cur)}
                  {invoiceCan(role, 'payments') && role !== 'member' && <button aria-label="Delete payment" className="text-ink-3 hover:text-red-600" onClick={() => { if (window.confirm('Delete this payment?')) run(() => invoicesApi.removePayment(id, p.id)) }}><Trash2 className="h-4 w-4" /></button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Record payment"
        footer={<><Button variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Button><Button disabled={busy || !(Number(pay.amount) > 0)} onClick={async () => { const r = await run(() => invoicesApi.addPayment(id, { ...pay, amount: Number(pay.amount) }), () => 'Payment recorded'); if (r) setPayOpen(false) }}>Save payment</Button></>}>
        <div className="space-y-3">
          <Field label={`Amount (balance ${money(i.balanceDue, cur)})`}><input type="number" min="0" step="any" className={inputCls} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
          <Field label="Date"><input type="date" className={inputCls} value={pay.paidOn} onChange={(e) => setPay({ ...pay, paidOn: e.target.value })} /></Field>
          <Field label="Method"><Select value={pay.method} onChange={(v) => setPay({ ...pay, method: v })} options={[...(METHODS).map((m) => ({ value: m, label: m.replace('_', ' ') }))]} allowEmpty={false} /></Field>
          <Field label="Reference"><input className={inputCls} value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} placeholder="UTR, cheque number…" /></Field>
        </div>
      </Modal>
    </Page>
  )
}
