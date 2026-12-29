'use client'

import { useState } from 'react'
import { Button, Checkbox, EmptyState, Input, Modal, SelectField } from '@webfudge/ui'
import { Pause, Play, Plus } from 'lucide-react'
import { recurringApi, customersApi, itemsApi } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { fmtDate, money, today, computeTotals } from '../../lib/format'
import { DataTable, ModalActions, NameCell, Notice, Page, RowAction, StatusBadge } from '../../components/shared'

const FREQ = ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']
const SCHEDULE_STATUS = { ACTIVE: ['Active', 'success'], PAUSED: ['Paused', 'warning'], ENDED: ['Ended', 'default'] }

export default function RecurringPage() {
  const list = useApi(() => recurringApi.list({ sort: 'nextRunOn:asc' }), [])
  const customers = useApi(() => customersApi.list(), [])
  const items = useApi(() => itemsApi.list(), [])
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ name: '', frequency: 'MONTHLY', nextRunOn: today(), autoSend: false, customerId: '', itemId: '', quantity: 1 })
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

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
    { key: 'name', label: 'Schedule', render: (_, r) => <NameCell title={r.name} subtitle={r.template?.billToCompany || r.template?.billToName} /> },
    { key: 'frequency', label: 'Repeats', render: (v) => String(v || '').charAt(0) + String(v || '').slice(1).toLowerCase() },
    { key: 'nextRunOn', label: 'Next run', render: (v) => fmtDate(v) },
    { key: 'amount', label: 'Amount', render: (_, r) => <span className="font-medium tabular-nums">{money(computeTotals(r.template || {}).total, r.template?.currency)}</span> },
    { key: 'status', label: 'Status', render: (v) => <StatusBadge status={v} map={SCHEDULE_STATUS} /> },
    { key: 'actions', label: '', render: (_, r) => <RowAction label={r.status === 'ACTIVE' ? 'Pause schedule' : 'Resume schedule'} icon={r.status === 'ACTIVE' ? Pause : Play} onClick={() => toggle(r)} /> },
  ]
  return (
    <Page
      title="Recurring"
      subtitle="Invoices that repeat on a schedule."
      actions={<>
        <Button variant="secondary" rounded="pill" disabled={busy} onClick={runDue}><Play className="h-4 w-4" />Run due now</Button>
        <Button rounded="pill" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />New schedule</Button>
      </>}
    >
      <Notice error={error || list.error} />
      <Notice tone="success">{notice}</Notice>
      <Notice>Schedules create their invoices when you press Run due now (or when a scheduler calls it). Nothing is generated automatically yet.</Notice>
      <DataTable
        columns={columns}
        rows={list.data?.data || []}
        loading={list.loading && !list.data}
        empty={<EmptyState title="No recurring invoices" description="Set up a schedule for retainers and subscriptions." action={<Button rounded="pill" onClick={() => setOpen(true)}>New schedule</Button>} />}
      />
      <Modal isOpen={open} onClose={() => setOpen(false)} title="New recurring invoice" size="lg">
        <div className="space-y-4">
          <Input label="Name" value={f.name} onChange={set('name')} placeholder="Monthly retainer — Acme" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField label="Customer" value={f.customerId} onChange={set('customerId')} placeholder="Select…">
              <option value="">Select…</option>
              {(customers.data?.data || []).map((c) => <option key={c.id} value={c.id}>{c.company || c.name}</option>)}
            </SelectField>
            <SelectField label="Item" value={f.itemId} onChange={set('itemId')} placeholder="Select…">
              <option value="">Select…</option>
              {(items.data?.data || []).map((c) => <option key={c.id} value={c.id}>{`${c.name} (${money(c.rate)})`}</option>)}
            </SelectField>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input label="Quantity" type="number" min="1" value={f.quantity} onChange={set('quantity')} />
            <SelectField label="Repeats" value={f.frequency} onChange={set('frequency')}>
              {FREQ.map((x) => <option key={x} value={x}>{x.charAt(0) + x.slice(1).toLowerCase()}</option>)}
            </SelectField>
            <Input label="First run" type="date" value={f.nextRunOn} onChange={set('nextRunOn')} />
          </div>
          <Checkbox label="Email each invoice to the customer" checked={f.autoSend} onChange={(v) => setF({ ...f, autoSend: v })} />
          <ModalActions>
            <Button variant="secondary" rounded="pill" onClick={() => setOpen(false)}>Cancel</Button>
            <Button rounded="pill" disabled={busy} onClick={save}>Create</Button>
          </ModalActions>
        </div>
      </Modal>
    </Page>
  )
}
