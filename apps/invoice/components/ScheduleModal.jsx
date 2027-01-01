'use client'

import { useEffect, useState } from 'react'
import { Plus, Repeat, X } from 'lucide-react'
import {
  Button, Checkbox, CustomerModal, GST_RATES, InlineNotice, Input, ItemInput, Modal, Select, billingToday, blankLine, draftFromInvoice, draftTotals, invoicePayload, newDraft, usedLines,
} from '@webfudge/ui'
import { recurringApi } from '../lib/api'
import { billingService } from '../lib/billing'
import { repeatWords, shortMoney } from '../lib/format'

const HOW_OFTEN = [{ value: 'WEEKLY', label: 'Every week' }, { value: 'MONTHLY', label: 'Every month' }, { value: 'QUARTERLY', label: 'Every 3 months' }, { value: 'YEARLY', label: 'Every year' }]
const nameOf = (c) => c.company || c.name
const NEW = '__new'

/** Add or change a repeating invoice: who, what, how often. `people` = { data, grow }. */
export function ScheduleModal({ isOpen, onClose, schedule, people, products, settings, onSaved, onPeopleChange }) {
  const [f, setF] = useState(null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!isOpen) return
    const draft = schedule ? draftFromInvoice(schedule.template || {}, settings) : newDraft('invoice', settings)
    setF({ draft, name: schedule?.name || '', frequency: schedule?.frequency || 'MONTHLY', nextRunOn: schedule?.nextRunOn || billingToday(), endsOn: schedule?.endsOn || '', autoSend: Boolean(schedule?.autoSend) })
    setError('')
    // Settings and lists are loaded once; only opening starts a new form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, schedule])
  if (!f) return null

  const set = (patch) => setF((x) => ({ ...x, ...patch }))
  const setDraft = (fn) => setF((x) => ({ ...x, draft: fn(x.draft) }))
  const setLine = (key, patch) => setDraft((d) => ({ ...d, lines: d.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }))
  const choose = (c) => setDraft((d) => ({
    ...d, customer: String(c.id), clientId: c.clientId || null, currency: c.currency || d.currency,
    to: { name: c.name || '', company: c.company || '', email: c.email || '', phone: c.phone || '', address: c.billingAddress || '', gstin: c.gstin || '' },
  }))
  const { draft } = f
  const lines = usedLines(draft.lines)
  const total = draftTotals(draft).total
  const options = people.data.map((c) => ({ value: String(c.id), label: nameOf(c) }))
  // A schedule made before customers were linked still shows who it is for.
  const value = people.data.find((c) => String(c.id) === String(draft.customer) || (draft.clientId && c.clientId === draft.clientId))?.id ?? (draft.to.company || draft.to.name ? 'kept' : '')
  if (value === 'kept') options.unshift({ value: 'kept', label: draft.to.company || draft.to.name })

  const submit = async (e) => {
    e.preventDefault()
    if (!value) return setError('Choose a customer first.')
    if (!lines.length || lines.some((l) => !l.name.trim())) return setError('Add at least one item, each with a name.')
    if (f.endsOn && f.endsOn < f.nextRunOn) return setError('The last day is before the next invoice.')
    if (f.autoSend && !draft.to.email) return setError('This customer has no email address. Add one, or untick the email box.')
    setBusy(true)
    setError('')
    try {
      // Number and dates are given when each invoice is made.
      const { invoiceNumber, invoiceDate, dueDate, customer, clientAccount, ...rest } = invoicePayload(draft)
      const template = { ...rest, ...(/^\d+$/.test(String(draft.customer || '')) ? { customer: Number(draft.customer) } : {}), ...(draft.clientId ? { clientAccount: draft.clientId } : {}) }
      await recurringApi.save(schedule?.id, {
        name: f.name.trim() || `${lines[0].name.trim()} for ${draft.to.company || draft.to.name}`, frequency: f.frequency, nextRunOn: f.nextRunOn, endsOn: f.endsOn || null, autoSend: f.autoSend, template,
        ...(schedule?.status === 'ENDED' ? { status: 'ACTIVE' } : {}),
      })
      onSaved(schedule ? 'Changes saved.' : `Set up. ${repeatWords(f.frequency, f.nextRunOn)}.`)
      onClose()
    } catch (err) { setError(err?.message || 'Could not save. Please try again.') } finally { setBusy(false) }
    return undefined
  }

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title={schedule ? 'Edit recurring invoice' : 'New recurring invoice'} subtitle="The same invoice again, on the days you choose." icon={Repeat} size="xl">
        <form onSubmit={submit} className="space-y-6">
          {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Customer" value={String(value)} placeholder="Choose a customer" menuPortal
              options={[...options, { value: NEW, label: 'Add a new customer' }]} allowEmpty={false}
              onChange={(id) => { if (id === NEW) return setAdding(true); const c = people.data.find((x) => String(x.id) === String(id)); if (c) choose(c); return undefined }}
            />
            <Input label="Name (only you see it)" placeholder="Monthly retainer" value={f.name} onChange={(e) => set({ name: e.target.value })} />
          </div>

          <div className="space-y-3">
            {draft.lines.map((l, n) => (
              <div key={l.key} className="flex flex-wrap items-end gap-3">
                <div className="min-w-[14rem] flex-1">
                  {n ? null : <p className="mb-1.5 text-xs font-medium text-ink-2">Item</p>}
                  <ItemInput
                    value={l.name} products={products} currency={draft.currency}
                    onChange={(name) => setLine(l.key, { name, productId: null })}
                    onPick={(p) => setLine(l.key, { productId: p.id, name: p.name, description: p.description || '', hsnSac: p.hsnSac || '', unit: /^nos$/i.test(p.unit || '') ? '' : p.unit || '', rate: String(Number(p.unitPrice) || 0), taxRate: Number(p.gstRate) || 0 })}
                  />
                </div>
                <Input containerClassName="w-20" label={n ? undefined : 'Qty'} aria-label="Quantity" type="number" min="0" step="any" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} />
                <Input containerClassName="w-32" label={n ? undefined : 'Price'} aria-label="Price" type="number" min="0" step="any" value={l.rate} onChange={(e) => setLine(l.key, { rate: e.target.value })} />
                <Select containerClassName="w-28" label={n ? undefined : 'GST'} aria-label="GST" value={l.taxRate} onChange={(v) => setLine(l.key, { taxRate: Number(v) })} options={[...new Set([...GST_RATES, l.taxRate])].map((r) => ({ value: r, label: r ? `${r}%` : 'None' }))} allowEmpty={false} menuPortal />
                <Button type="button" variant="ghost" className="h-10 w-10 !p-0" aria-label="Remove item" title="Remove" disabled={draft.lines.length === 1} onClick={() => setDraft((d) => ({ ...d, lines: d.lines.filter((x) => x.key !== l.key) }))}><X className="h-4 w-4" aria-hidden /></Button>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button type="button" variant="secondary" size="sm" rounded="pill" onClick={() => setDraft((d) => ({ ...d, lines: [...d.lines, blankLine(d.defaultTax)] }))}><Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden />Add an item</Button>
              <p className="text-sm text-ink-2">Each time, with tax <span className="ml-2 text-base font-semibold tabular-nums text-ink">{shortMoney(total, draft.currency)}</span></p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Select label="How often" value={f.frequency} onChange={(frequency) => set({ frequency })} options={HOW_OFTEN} allowEmpty={false} menuPortal />
            <Input label={schedule ? 'Next invoice on' : 'First invoice on'} type="date" required value={f.nextRunOn} onChange={(e) => set({ nextRunOn: e.target.value })} />
            <Input label="Stop after (optional)" type="date" value={f.endsOn} min={f.nextRunOn || undefined} onChange={(e) => set({ endsOn: e.target.value })} />
          </div>
          <Checkbox label="Email each invoice to the customer" description="Otherwise it waits in your drafts for you to check." checked={f.autoSend} onChange={(autoSend) => set({ autoSend })} />
          <Modal.Footer>
            <Button type="button" variant="secondary" rounded="pill" onClick={onClose}>Cancel</Button>
            <Button type="submit" rounded="pill" loading={busy}>{schedule ? 'Save changes' : 'Set up'}</Button>
          </Modal.Footer>
        </form>
      </Modal>
      <CustomerModal isOpen={adding} onClose={() => setAdding(false)} grow={people.grow} save={billingService.saveCustomer} onSaved={(c) => { onPeopleChange(c); choose(c) }} />
    </>
  )
}
