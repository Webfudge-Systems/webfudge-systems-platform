'use client'

import { useState } from 'react'
import { Plus, Play } from 'lucide-react'
import { recurringApi, customersApi, itemsApi } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { fmtDate, money, today, computeTotals } from '../../lib/format'
import { Page, PageHeader, Button, Table, Empty, ErrorNote, Modal, Field, inputCls } from '../../components/ui'

const FREQ = ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']

export default function RecurringPage() {
  const list = useApi(() => recurringApi.list({ sort: 'nextRunOn:asc' }), [])
  const customers = useApi(() => customersApi.list(), [])
  const items = useApi(() => itemsApi.list(), [])
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ name: '', frequency: 'MONTHLY', nextRunOn: today(), autoSend: false, customerId: '', itemId: '', quantity: 1 })
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    setError(null); setBusy(true)
    try {
      const c = (customers.data?.data || []).find((x) => String(x.id) === String(f.customerId))
      const it = (items.data?.data || []).find((x) => String(x.id) === String(f.itemId))
      if (!f.name || !c || !it) throw new Error('Name, customer and item are required')
      const lineItems = [{ description: it.name, hsnSac: it.hsnSac, quantity: Number(f.quantity || 1), rate: Number(it.rate), taxRate: Number(it.taxRate) }]
      const template = { documentType: 'INVOICE', currency: c.currency || 'INR', lineItems, taxRate: Number(it.taxRate), discount: 0, billToName: c.name, billToCompany: c.company, billToEmail: c.email, billToPhone: c.phone, billToAddress: c.billingAddress, billToGstin: c.gstin }
      await recurringApi.create({ name: f.name, frequency: f.frequency, nextRunOn: f.nextRunOn, autoSend: f.autoSend, template })
      setOpen(false); list.reload()
    } catch (e) { setError(e) } finally { setBusy(false) }
  }
  async function runDue() {
    setBusy(true); setError(null)
    try { const r = await recurringApi.runDue(); setNotice(`${r.data.generated} invoice(s) generated`); list.reload() } catch (e) { setError(e) } finally { setBusy(false) }
  }
  const toggle = async (r) => { try { await recurringApi.update(r.id, { status: r.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' }); list.reload() } catch (e) { setError(e) } }

  const columns = [
    { key: 'name', label: 'Schedule', render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'billTo', label: 'Customer', render: (r) => r.template?.billToCompany || r.template?.billToName || '—' },
    { key: 'frequency', label: 'Repeats' },
    { key: 'next', label: 'Next run', render: (r) => fmtDate(r.nextRunOn) },
    { key: 'amount', label: 'Amount', align: 'right', render: (r) => money(computeTotals(r.template || {}).total, r.template?.currency) },
    { key: 'status', label: 'Status' },
    { key: 'act', label: '', render: (r) => <button className="text-sm text-accent hover:underline" onClick={() => toggle(r)}>{r.status === 'ACTIVE' ? 'Pause' : 'Resume'}</button> },
  ]
  return (
    <Page>
      <PageHeader title="Recurring" subtitle="Invoices that repeat on a schedule." actions={<><Button variant="secondary" disabled={busy} onClick={runDue}><Play className="h-4 w-4" />Run due now</Button><Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />New schedule</Button></>} />
      <ErrorNote error={error || list.error} />
      {notice && <p role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
      <p className="mb-4 text-sm text-ink-3">Schedules create their invoices when you press Run due now (or when a scheduler calls it). Nothing is generated automatically yet.</p>
      <Table columns={columns} rows={list.data?.data || []} empty={<Empty title="No recurring invoices" hint="Set up a schedule for retainers and subscriptions." />} />
      <Modal open={open} onClose={() => setOpen(false)} title="New recurring invoice" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button disabled={busy} onClick={save}>Create</Button></>}>
        <div className="space-y-3">
          <Field label="Name"><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Monthly retainer — Acme" /></Field>
          <Field label="Customer"><select className={inputCls} value={f.customerId} onChange={(e) => setF({ ...f, customerId: e.target.value })}><option value="">Select…</option>{(customers.data?.data || []).map((c) => <option key={c.id} value={c.id}>{c.company || c.name}</option>)}</select></Field>
          <Field label="Item"><select className={inputCls} value={f.itemId} onChange={(e) => setF({ ...f, itemId: e.target.value })}><option value="">Select…</option>{(items.data?.data || []).map((c) => <option key={c.id} value={c.id}>{c.name} ({money(c.rate)})</option>)}</select></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Quantity"><input type="number" min="1" className={inputCls} value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></Field>
            <Field label="Repeats"><select className={inputCls} value={f.frequency} onChange={(e) => setF({ ...f, frequency: e.target.value })}>{FREQ.map((x) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="First run"><input type="date" className={inputCls} value={f.nextRunOn} onChange={(e) => setF({ ...f, nextRunOn: e.target.value })} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.autoSend} onChange={(e) => setF({ ...f, autoSend: e.target.checked })} />Email each invoice to the customer</label>
        </div>
      </Modal>
    </Page>
  )
}
