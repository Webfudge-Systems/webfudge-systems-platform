'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { Button, Card, EmptyState, Input, Modal, SelectField, Table } from '@webfudge/ui'
import { Copy, Mail, Pencil, Printer, Trash2, Wallet, XCircle } from 'lucide-react'
import { invoicesApi, paymentsApi } from '../../../lib/api'
import { useApi } from '../../../lib/useApi'
import { money, fmtDate, today } from '../../../lib/format'
import { useInvoiceRole } from '../../../lib/useInvoiceRole'
import { invoiceCan } from '../../../lib/roles'
import { Loading, ModalActions, Notice, Page, RowAction, StatusBadge } from '../../../components/shared'

const METHODS = ['BANK_TRANSFER', 'UPI', 'CASH', 'CARD', 'CHEQUE', 'OTHER']
const docName = (i) => (i.documentType || 'INVOICE').replace('_', ' ')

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

  const crumbs = [{ label: 'Invoices', href: '/invoices' }, { label: i?.invoiceNumber || 'Invoice' }]
  if (inv.error) return <Page title="Invoice" breadcrumb={crumbs} showBack><Notice error={inv.error} /></Page>
  if (!i) return <Page title="Invoice" breadcrumb={crumbs} showBack><Loading /></Page>

  const cur = i.currency || 'INR'
  const lines = Array.isArray(i.lineItems) ? i.lineItems : []
  const open = Number(i.balanceDue) > 0 && !['CANCELLED', 'DRAFT'].includes(i.status)
  const isDraft = i.status === 'DRAFT'
  const lineColumns = [
    { key: 'description', label: 'Description', render: (v) => <span className="font-medium text-ink">{v}</span> },
    { key: 'hsnSac', label: 'HSN/SAC', render: (v) => v || '—' },
    { key: 'quantity', label: 'Qty' },
    { key: 'rate', label: 'Rate', render: (v) => <span className="tabular-nums">{money(v, cur)}</span> },
    { key: 'taxRate', label: 'Tax', render: (v) => `${Number(v || 0)}%` },
    { key: 'amount', label: 'Amount', render: (_, l) => <span className="font-medium tabular-nums">{money(Number(l.quantity) * Number(l.rate), cur)}</span> },
  ]
  const payments = pays.data?.data || []

  return (
    <Page
      title={i.invoiceNumber}
      subtitle={`${docName(i)} · ${i.billToCompany || i.billToName || ''}`}
      breadcrumb={crumbs}
      showBack
      actions={<>
        <StatusBadge status={i.status} />
        <Button variant="secondary" rounded="pill" onClick={() => window.print()}><Printer className="h-4 w-4" />Print / PDF</Button>
        <Button variant="secondary" rounded="pill" disabled={busy} onClick={() => run(() => invoicesApi.duplicate(id), (r) => { router.push(`/invoices/${r.data.id}`); return 'Duplicated' })}><Copy className="h-4 w-4" />Duplicate</Button>
        {i.status !== 'CANCELLED' && <Link href={`/invoices/${id}/edit`}><Button variant="secondary" rounded="pill"><Pencil className="h-4 w-4" />Edit</Button></Link>}
        {i.status !== 'CANCELLED' && (
          <Button
            variant={isDraft ? 'primary' : 'secondary'}
            rounded="pill"
            disabled={busy || !i.billToEmail}
            title={i.billToEmail ? '' : 'No customer email'}
            onClick={() => run(() => invoicesApi.send(id), (r) => (r.meta?.email?.mock ? 'Marked as sent (email provider not set up yet, nothing was delivered)' : `Emailed to ${r.meta?.email?.to}`))}
          >
            <Mail className="h-4 w-4" />{isDraft ? 'Send' : 'Resend'}
          </Button>
        )}
      </>}
    >
      <Notice error={error} className="no-print" />
      <Notice tone="success" className="no-print">{notice}</Notice>

      <Card className="print-sheet !p-8">
        <div className="flex flex-wrap justify-between gap-6">
          <div>
            {i.fromOrgLogo && <img src={i.fromOrgLogo} alt="" className="mb-3 h-12 w-auto" />}
            <p className="text-lg font-semibold text-ink">{i.fromOrgName || 'Your business'}</p>
            <p className="whitespace-pre-line text-sm text-ink-2">{i.fromOrgAddress}</p>
            {i.fromOrgGstin && <p className="text-sm text-ink-2">GSTIN {i.fromOrgGstin}</p>}
          </div>
          <div className="text-right text-sm">
            <p className="text-3xl font-semibold capitalize tracking-tight text-ink">{docName(i).toLowerCase()}</p>
            <p className="text-ink-2">{i.invoiceNumber}</p>
            <p className="mt-2 text-ink-2">Date: {fmtDate(i.invoiceDate)}</p>
            <p className="text-ink-2">Due: {fmtDate(i.dueDate)}</p>
          </div>
        </div>
        <div className="mt-6 text-sm">
          <p className="text-xs font-medium text-ink-3">Bill to</p>
          <p className="font-semibold text-ink">{i.billToCompany || i.billToName}</p>
          {i.billToCompany && i.billToName && <p className="text-ink">{i.billToName}</p>}
          <p className="whitespace-pre-line text-ink-2">{i.billToAddress}</p>
          {i.billToGstin && <p className="text-ink-2">GSTIN {i.billToGstin}</p>}
        </div>
        <div className="-mx-8 mt-6">
          <Table columns={lineColumns} data={lines.map((l, k) => ({ ...l, id: k }))} keyField="id" variant="modernEmbedded" />
        </div>
        <dl className="ml-auto mt-4 w-full max-w-xs space-y-2 text-sm">
          <div className="flex justify-between"><dt className="text-ink-2">Subtotal</dt><dd className="tabular-nums">{money(i.subtotal, cur)}</dd></div>
          {Number(i.discount) > 0 && <div className="flex justify-between"><dt className="text-ink-2">Discount</dt><dd className="tabular-nums">-{money(i.discount, cur)}</dd></div>}
          <div className="flex justify-between"><dt className="text-ink-2">{i.taxLabel || 'Tax'}</dt><dd className="tabular-nums">{money(Number(i.total) - Number(i.subtotal) + Number(i.discount || 0), cur)}</dd></div>
          <div className="flex justify-between border-t border-line pt-3 font-semibold text-ink"><dt>Total</dt><dd className="tabular-nums">{money(i.total, cur)}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-2">Paid</dt><dd className="tabular-nums">{money(i.amountPaid, cur)}</dd></div>
          <div className="flex justify-between text-base font-semibold text-ink"><dt>Balance due</dt><dd className="tabular-nums">{money(i.balanceDue, cur)}</dd></div>
        </dl>
        {(i.notes || i.termsAndConditions) && (
          <div className="mt-6 grid gap-4 border-t border-line pt-4 text-sm md:grid-cols-2">
            {i.notes && <div><p className="text-xs font-medium text-ink-3">Notes</p><p className="whitespace-pre-line text-ink">{i.notes}</p></div>}
            {i.termsAndConditions && <div><p className="text-xs font-medium text-ink-3">Terms</p><p className="whitespace-pre-line text-ink">{i.termsAndConditions}</p></div>}
          </div>
        )}
      </Card>

      <Card
        className="no-print"
        title="Payments"
        subtitle="Money received against this invoice."
        actions={<>
          {i.status !== 'CANCELLED' && Number(i.amountPaid) === 0 && (
            <Button variant="danger" rounded="pill" size="sm" disabled={busy} onClick={() => { if (window.confirm('Cancel this invoice?')) run(() => invoicesApi.update(id, { status: 'CANCELLED' })) }}><XCircle className="h-4 w-4" />Cancel invoice</Button>
          )}
          {canPay && open && (
            <Button variant={isDraft ? 'secondary' : 'primary'} rounded="pill" size="sm" onClick={() => { setPay({ amount: String(i.balanceDue), paidOn: today(), method: 'BANK_TRANSFER', reference: '' }); setPayOpen(true) }}><Wallet className="h-4 w-4" />Record payment</Button>
          )}
        </>}
      >
        {payments.length === 0 ? (
          <EmptyState title="No payments recorded" />
        ) : (
          <ul className="divide-y divide-line">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                <span className="text-ink">{fmtDate(p.paidOn)} · {String(p.method).replace('_', ' ')}{p.reference ? ` · ${p.reference}` : ''}</span>
                <span className="flex items-center gap-2 font-medium tabular-nums text-ink">
                  {money(p.amount, cur)}
                  {canPay && role !== 'member' && <RowAction label="Delete payment" icon={Trash2} danger onClick={() => { if (window.confirm('Delete this payment?')) run(() => invoicesApi.removePayment(id, p.id)) }} />}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal isOpen={payOpen} onClose={() => setPayOpen(false)} title="Record payment" size="md">
        <div className="space-y-4">
          <Input label={`Amount (balance ${money(i.balanceDue, cur)})`} type="number" min="0" step="any" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
          <Input label="Date" type="date" value={pay.paidOn} onChange={(e) => setPay({ ...pay, paidOn: e.target.value })} />
          <SelectField label="Method" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
            {METHODS.map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}
          </SelectField>
          <Input label="Reference" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} placeholder="UTR, cheque number…" />
          <ModalActions>
            <Button variant="secondary" rounded="pill" onClick={() => setPayOpen(false)}>Cancel</Button>
            <Button rounded="pill" disabled={busy || !(Number(pay.amount) > 0)} onClick={async () => { const r = await run(() => invoicesApi.addPayment(id, { ...pay, amount: Number(pay.amount) }), () => 'Payment recorded'); if (r) setPayOpen(false) }}>Save payment</Button>
          </ModalActions>
        </div>
      </Modal>
    </Page>
  )
}
