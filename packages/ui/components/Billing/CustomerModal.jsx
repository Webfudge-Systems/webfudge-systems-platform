'use client'

import { useEffect, useState } from 'react'
import { UserPlus, UserRound } from 'lucide-react'
import { Button } from '../Button'
import { Checkbox } from '../Checkbox'
import { InlineNotice } from '../InlineNotice'
import { Input } from '../Input'
import { Modal } from '../Modal'
import { Select } from '../Select'
import { Textarea } from '../Textarea'
import { CURRENCIES, isGstin } from './billing'

const BLANK = { name: '', company: '', email: '', phone: '', gstin: '', pan: '', billingAddress: '', shippingAddress: '', currency: 'INR', paymentTermsDays: 15, notes: '' }

/**
 * Add or edit a customer. When the organization also has Fudge Grow (`grow`), a customer can be a client there too:
 * one box decides it for a new customer, and one who already is a client is edited in both places at once.
 */
export function CustomerModal({ isOpen, onClose, customer, grow = false, save, onSaved }) {
  const [f, setF] = useState(BLANK)
  const [asClient, setAsClient] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const editing = Boolean(customer?.id)
  const isClient = Boolean(customer?.isClient)
  useEffect(() => {
    if (!isOpen) return
    setF(Object.fromEntries(Object.keys(BLANK).map((k) => [k, customer?.[k] ?? BLANK[k]])))
    setAsClient(!customer?.id)
    setError('')
  }, [isOpen, customer])
  const bind = (k) => ({ value: f[k] ?? '', onChange: (e) => setF((x) => ({ ...x, [k]: e.target.value })) })

  const submit = async (e) => {
    e.preventDefault()
    if (!f.name.trim() && !f.company.trim()) return setError('Add a name or a company')
    if (f.gstin.trim() && !isGstin(f.gstin)) return setError('That GSTIN looks wrong. It has 15 characters, like 27ABCDE1234F1Z5.')
    setBusy(true)
    setError('')
    try {
      const saved = await save(customer?.id || null, { ...f, gstin: f.gstin.trim().toUpperCase(), ...(grow && !isClient ? { addAsClient: asClient } : {}) })
      onSaved?.(saved)
      onClose()
    } catch (err) {
      setError(err?.message || 'Could not save the customer')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={editing ? 'Edit customer' : 'New customer'} subtitle={isClient ? 'Also a client in Fudge Grow. Changes show in both.' : undefined} icon={editing ? UserRound : UserPlus} size="lg">
      <form onSubmit={submit} className="space-y-4">
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Company" autoFocus {...bind('company')} />
          <Input label="Contact name" {...bind('name')} />
          <Input label="Email" type="email" {...bind('email')} />
          <Input label="Phone" {...bind('phone')} />
          <Input label="GSTIN" {...bind('gstin')} />
          <Input label="PAN" {...bind('pan')} />
          <Textarea label="Billing address" rows={2} {...bind('billingAddress')} />
          <Textarea label="Shipping address (if different)" rows={2} {...bind('shippingAddress')} />
          <Select label="Currency" value={f.currency} onChange={(v) => setF((x) => ({ ...x, currency: v }))} options={CURRENCIES} allowEmpty={false} menuPortal />
          <Input label="Days to pay" type="number" min="0" {...bind('paymentTermsDays')} />
        </div>
        {grow && !isClient ? <Checkbox label="Also add as a client in Fudge Grow" description="Sales can then see this customer, their invoices and their quotes." checked={asClient} onChange={setAsClient} /> : null}
        <Modal.Footer>
          <Button type="button" variant="secondary" rounded="pill" onClick={onClose}>Cancel</Button>
          <Button type="submit" rounded="pill" loading={busy}>{editing ? 'Save customer' : 'Add customer'}</Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}
