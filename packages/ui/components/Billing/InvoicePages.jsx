'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Ban, Copy, Mail, Pencil, Plus, Send, Trash2, Wallet } from 'lucide-react'
import { Button } from '../Button'
import { Card } from '../Card'
import { InlineNotice } from '../InlineNotice'
import { Input } from '../Input'
import { Modal } from '../Modal'
import { Select } from '../Select'
import { Textarea } from '../Textarea'
import { DetailSkeleton, FormSkeleton } from '../../feedback'
import {
  INVOICE_STATUS, PAYMENT_METHODS, billingDate, billingMoney, billingToday, blankLine, daysBetween, draftFromInvoice, draftToDoc, draftTotals, dueNote, invoicePayload, newDraft, plusDays,
} from './billing'
import { BillingDetail } from './BillingDetail'
import { BillingEditor, applyCustomer } from './BillingEditor'
import { emailDocumentPdf } from './downloadPdf'
import { BillingSection } from './parts'
import { IconButton } from './ProposalSections'

const IDEA = 'fudge:invoice-idea'
/** Hands a described invoice to the editor: { customer, lines: [{ name, qty, rate }], dueDays, discount, notes }. */
export const keepInvoiceIdea = (idea) => window.sessionStorage.setItem(IDEA, JSON.stringify(idea))

const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()
function fromIdea(draft, idea, customers, products) {
  const who = String(idea.customer || '').trim()
  const c = who && (customers.find((x) => same(x.company, who) || same(x.name, who)) || customers.find((x) => `${x.company} ${x.name}`.toLowerCase().includes(who.toLowerCase())))
  let d = c ? applyCustomer(draft, c) : { ...draft, to: { ...draft.to, company: who } }
  const lines = (idea.lines || []).map((l) => {
    const p = products.find((x) => same(x.name, l.name))
    return { ...blankLine(draft.defaultTax), name: l.name || '', description: l.description || '', qty: String(l.qty || 1), rate: String(l.rate ?? p?.unitPrice ?? ''), ...(l.taxRate != null ? { taxRate: Number(l.taxRate) } : {}), ...(p ? { productId: p.id, hsnSac: p.hsnSac || '', taxRate: Number(l.taxRate ?? p.gstRate) || 0 } : {}) }
  })
  if (lines.length) d = { ...d, lines }
  if (idea.dueDays != null) d.dueDate = plusDays(d.date, idea.dueDays)
  if (Number(idea.discount)) d.discount = String(idea.discount)
  if (idea.notes) d.notes = idea.notes
  return d
}

/** New or edited invoice, the same in Fudge Invoice and Fudge Grow. `base` is the list's address in that app. */
export function InvoiceEditorPage({ Header, breadcrumb, service, id, base, customerId }) {
  const router = useRouter()
  const [ready, setReady] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    Promise.all([service.settings(), service.customers(), service.products().catch(() => []), id ? service.invoice(id) : null])
      .then(([settings, people, products, invoice]) => {
        if (!live) return
        let initial = invoice ? draftFromInvoice(invoice, settings.data) : newDraft('invoice', settings.data)
        if (!invoice) {
          const start = customerId && people.data.find((c) => String(c.id) === String(customerId) || `client-${c.clientId}` === String(customerId))
          if (start) initial = applyCustomer(initial, start)
          try {
            const idea = JSON.parse(window.sessionStorage.getItem(IDEA))
            window.sessionStorage.removeItem(IDEA)
            if (idea) initial = fromIdea(initial, idea, people.data, products)
          } catch { /* a damaged note is not worth stopping for */ }
        } else {
          // A client without billing details yet is listed under the client's own id once they are saved.
          const c = people.data.find((x) => String(x.id) === String(initial.customer)) || (initial.clientId && people.data.find((x) => x.clientId === initial.clientId))
          if (c) initial.customer = c.id
        }
        setReady({ settings, people, products, initial })
      })
      .catch((e) => live && setError(e?.message || 'Could not open this page'))
    return () => { live = false }
  }, [service, id, customerId])

  const title = id ? `Edit ${ready?.initial.number || 'invoice'}` : 'New invoice'
  const header = { title, breadcrumb: [...breadcrumb, { label: title }], showBack: true }
  if (!ready) {
    return (
      <div className="space-y-6 p-4 md:p-6">
        <Header {...header} />
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : <div className="grid grid-cols-1 gap-6 lg:grid-cols-2"><FormSkeleton card label="Opening the invoice" /><FormSkeleton card label="Opening the preview" /></div>}
      </div>
    )
  }
  const { settings, people, products, initial } = ready
  return (
    <BillingEditor
      Header={Header}
      header={header}
      initial={initial}
      settings={settings.data}
      canSaveDefault={settings.canEdit}
      saveDefaultDesign={(p) => service.saveSettings({ pdfTemplate: p.template, pdfAccent: p.accent })}
      customers={people.data}
      grow={people.grow}
      saveCustomer={service.saveCustomer}
      products={products}
      editing={Boolean(id)}
      canSend={!id}
      onCancel={() => router.push(id ? `${base}/${id}` : base)}
      onSave={async (draft, { send }) => {
        const body = invoicePayload(draft)
        const saved = id ? await service.updateInvoice(id, body) : await service.createInvoice(body)
        if (send) {
          const sent = { ...draft, number: saved.invoiceNumber || draft.number }
          const attachment = await emailDocumentPdf({ doc: draftToDoc(sent, settings.data), template: draft.template, accent: draft.accent }).catch(() => null)
          // The invoice is saved either way; a mail problem is shown on its own page instead of losing the form.
          await service.sendInvoice(saved.id, { attachment }).catch(() => window.sessionStorage.setItem('fudge:invoice-unsent', String(saved.id)))
        }
        router.push(`${base}/${saved.id}`)
      }}
    />
  )
}

export function PaymentModal({ isOpen, onClose, invoice, onSave }) {
  const [f, setF] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { if (isOpen) { setF({ amount: String(invoice.balanceDue ?? ''), paidOn: billingToday(), method: 'BANK_TRANSFER', reference: '' }); setError('') } }, [isOpen, invoice])
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try { await onSave({ ...f, amount: Number(f.amount) }); onClose() } catch (err) { setError(err?.message || 'Could not save the payment') } finally { setBusy(false) }
  }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Record a payment" subtitle={`${billingMoney(invoice.balanceDue, invoice.currency)} is still to be paid.`} icon={Wallet}>
      <form onSubmit={submit} className="space-y-4">
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Amount" type="number" min="0.01" step="0.01" required autoFocus value={f.amount || ''} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          <Input label="Paid on" type="date" required value={f.paidOn || ''} onChange={(e) => setF({ ...f, paidOn: e.target.value })} />
          <Select label="How" value={f.method || 'BANK_TRANSFER'} onChange={(method) => setF({ ...f, method })} allowEmpty={false} menuPortal options={Object.entries(PAYMENT_METHODS).map(([value, label]) => ({ value, label }))} />
          <Input label="Reference" placeholder="UTR or cheque number" value={f.reference || ''} onChange={(e) => setF({ ...f, reference: e.target.value })} />
        </div>
        <Modal.Footer>
          <Button type="button" variant="secondary" rounded="pill" onClick={onClose}>Cancel</Button>
          <Button type="submit" rounded="pill" loading={busy}>Save payment</Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}

/** Sends the document by email with the PDF attached. `reminder` starts with friendlier words. */
export function SendInvoiceModal({ isOpen, onClose, invoice, reminder, onSend }) {
  const [to, setTo] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!isOpen) return
    setTo(invoice?.billToEmail || '')
    setMessage(reminder ? `Hello${invoice?.billToName ? ` ${invoice.billToName}` : ''},\n\nA friendly reminder that invoice ${invoice?.invoiceNumber} is ${dueNote(invoice).toLowerCase() || 'waiting for payment'}. The invoice is attached.\n\nThank you.` : `Hello${invoice?.billToName ? ` ${invoice.billToName}` : ''},\n\nPlease find your invoice attached.\n\nThank you.`)
    setError('')
  }, [isOpen, invoice, reminder])
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try { await onSend({ to: to.trim(), message: message.trim() }); onClose() } catch (err) { setError(err?.message || 'Could not send the email') } finally { setBusy(false) }
  }
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={reminder ? 'Send a reminder' : 'Send invoice'} subtitle="The PDF goes along as an attachment." icon={Mail}>
      <form onSubmit={submit} className="space-y-4">
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        <Input label="To" type="email" required value={to} onChange={(e) => setTo(e.target.value)} />
        <Textarea label="Message" rows={6} value={message} onChange={(e) => setMessage(e.target.value)} />
        <Modal.Footer>
          <Button type="button" variant="secondary" rounded="pill" onClick={onClose}>Cancel</Button>
          <Button type="submit" rounded="pill" loading={busy}>{reminder ? 'Send reminder' : 'Send invoice'}</Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}

/** Sends an invoice with its PDF. Returns the words to show afterwards. */
export async function sendInvoiceWithPdf(service, invoice, settings, { to, message }) {
  const draft = draftFromInvoice(invoice, settings)
  const attachment = await emailDocumentPdf({ doc: draftToDoc(draft, settings), template: draft.template, accent: draft.accent }).catch(() => null)
  const r = await service.sendInvoice(invoice.id, { to, message, attachment })
  return r?.meta?.email?.mock ? 'Marked as sent. Email is not set up yet, so nothing was delivered.' : `Sent to ${r?.meta?.email?.to || to}.`
}

/** One invoice, the same in Fudge Invoice and Fudge Grow. `can` = { write, pay, manage }. */
export function InvoiceDetailPage({ Header, breadcrumb, service, id, base, can, customerHref }) {
  const router = useRouter()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [dialog, setDialog] = useState(null)
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    const [invoice, settings, payments] = await Promise.all([service.invoice(id), service.settings(), service.payments(id)])
    const others = await service.customerInvoices({ customer: invoice.customer?.id, clientAccount: invoice.clientAccount?.id })
    setData({ invoice, settings, payments, others })
  }, [service, id])
  useEffect(() => {
    load().then(() => {
      if (window.sessionStorage.getItem('fudge:invoice-unsent') === String(id)) { window.sessionStorage.removeItem('fudge:invoice-unsent'); setError('The invoice is saved, but the email could not be sent. Try Send again.') }
    }).catch((e) => setError(e?.message || 'Could not open this invoice'))
  }, [load, id])
  useEffect(() => { if (!done) return undefined; const t = setTimeout(() => setDone(''), 5000); return () => clearTimeout(t) }, [done])

  const draft = useMemo(() => (data ? draftFromInvoice(data.invoice, data.settings.data) : null), [data])
  const doc = useMemo(() => (draft ? draftToDoc(draft, data.settings.data) : null), [draft, data])
  const act = async (key, fn, words) => {
    setBusy(key)
    setError('')
    try { const r = await fn(); await load(); setDone(typeof words === 'function' ? words(r) : words || '') } catch (e) { setError(e?.message || 'That did not work. Please try again.') } finally { setBusy('') }
  }

  const crumbs = [...breadcrumb, { label: data?.invoice.invoiceNumber || 'Invoice' }]
  if (!data) {
    return (
      <div className="space-y-6 p-4 md:p-6">
        <Header title="Invoice" breadcrumb={crumbs} showBack />
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : <DetailSkeleton label="Opening the invoice" />}
      </div>
    )
  }
  const { invoice: i, settings, payments, others } = data
  const money = (v) => billingMoney(v, i.currency)
  const totals = draftTotals(draft)
  const isDraft = i.status === 'DRAFT'
  const cancelled = i.status === 'CANCELLED'
  const open = !cancelled && Number(i.balanceDue) > 0
  const late = i.status === 'OVERDUE' || (i.dueDate && open && !isDraft && daysBetween(billingToday(), i.dueDate) < 0)
  const lastPaid = payments[0]?.paidOn
  const delays = others.filter((o) => o.status === 'PAID' && o.dueDate && o.paidOn).map((o) => daysBetween(o.dueDate, o.paidOn))
  const billed = others.filter((o) => !['DRAFT', 'CANCELLED'].includes(o.status))
  const owed = billed.reduce((n, o) => n + Number(o.balanceDue || 0), 0)
  const who = i.billToCompany || i.billToName || 'No customer'
  const href = customerHref?.(i)

  return (
    <BillingDetail
      Header={Header}
      header={{ title: i.invoiceNumber || 'Invoice', subtitle: `${doc.title} for ${who}`, breadcrumb: crumbs, showBack: true }}
      doc={doc}
      template={draft.template}
      accent={draft.accent}
      status={INVOICE_STATUS[late ? 'OVERDUE' : i.status] || [i.status, 'default']}
      note={dueNote(i)}
      noteTone={late ? 'bad' : ''}
      canEdit={can.write}
      canSaveDefault={settings.canEdit}
      onDesign={async (pick, asDefault) => {
        await act('design', async () => {
          await service.updateInvoice(id, { pdfTemplate: pick.template, pdfAccent: pick.accent })
          if (asDefault) await service.saveSettings({ pdfTemplate: pick.template, pdfAccent: pick.accent })
        }, 'Design changed.')
      }}
      message={<>
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        {done ? <InlineNotice tone="success" floating>{done}</InlineNotice> : null}
      </>}
      secondary={can.write && !cancelled ? <Button variant="secondary" rounded="pill" onClick={() => router.push(`${base}/${id}/edit`)}><Pencil className="mr-1.5 h-4 w-4" aria-hidden />Edit</Button> : null}
      primary={
        cancelled || !can.write ? null
          : isDraft ? <Button rounded="pill" onClick={() => setDialog('send')}><Send className="mr-1.5 h-4 w-4" aria-hidden />Send</Button>
            : open && can.pay ? <Button rounded="pill" onClick={() => setDialog('pay')}><Wallet className="mr-1.5 h-4 w-4" aria-hidden />Record payment</Button> : null
      }
      menu={[
        can.write && isDraft && { label: 'Mark as sent', icon: Send, onClick: () => act('sent', () => service.updateInvoice(id, { status: 'SENT' }), 'Marked as sent.') },
        can.write && isDraft && can.pay && open && { label: 'Record payment', icon: Wallet, onClick: () => setDialog('pay') },
        can.write && !isDraft && !cancelled && { label: open ? 'Send a reminder' : 'Send again', icon: Mail, onClick: () => setDialog(open ? 'remind' : 'send') },
        can.write && { label: 'Duplicate', icon: Copy, onClick: () => act('copy', async () => { const c = await service.duplicateInvoice(id); router.push(`${base}/${c.id}`) }) },
        can.write && !cancelled && { label: 'Cancel invoice', icon: Ban, onClick: () => setDialog('cancel') },
        can.write && cancelled && { label: 'Bring back as draft', icon: Pencil, onClick: () => act('draft', () => service.updateInvoice(id, { status: 'DRAFT' }), 'Back to draft.') },
        can.manage && { label: 'Delete', icon: Trash2, danger: true, onClick: () => setDialog('delete') },
      ]}
      facts={[
        { label: 'Total', value: money(i.total) },
        { label: 'Still to pay', value: money(i.balanceDue), tone: late ? 'bad' : open ? '' : 'good' },
        totals.tax ? { label: 'Tax', value: money(totals.tax) } : null,
        { label: 'Date', value: billingDate(i.invoiceDate) },
        { label: 'Due', value: billingDate(i.dueDate) },
        { label: 'Last payment', value: billingDate(lastPaid) },
      ]}
    >
      <Card>
        <BillingSection title="Payments" action={can.pay && open ? <Button variant="ghost" size="sm" rounded="pill" className="-mr-3" onClick={() => setDialog('pay')}><Plus className="mr-1.5 h-4 w-4" aria-hidden />Add</Button> : null}>
          {payments.length ? (
            <ul className="divide-y divide-line">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-ink">{PAYMENT_METHODS[p.method] || p.method}</p>
                    <p className="truncate text-xs text-ink-2">{[billingDate(p.paidOn), p.reference].filter(Boolean).join(' · ')}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[13px] font-semibold tabular-nums text-ink">{money(p.amount)}</span>
                    {can.manage ? <IconButton label="Remove payment" icon={Trash2} disabled={Boolean(busy)} onClick={() => setDialog({ payment: p })} /> : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="text-[13px] text-ink-2">{open ? 'Nothing received yet.' : 'No payments recorded.'}</p>}
        </BillingSection>
      </Card>

      <Card>
        <BillingSection title="Customer" action={href ? <Button variant="ghost" size="sm" rounded="pill" className="-mr-3" onClick={() => router.push(href)}>Open</Button> : null}>
          <div>
            <p className="text-[13px] font-semibold text-ink">{who}</p>
            <p className="text-xs leading-relaxed text-ink-2">{[i.billToCompany && i.billToName !== i.billToCompany && i.billToName, i.billToEmail, i.billToPhone].filter(Boolean).join(' · ') || 'No contact details'}</p>
          </div>
          {billed.length > 1 ? (
            <div className="grid grid-cols-3 gap-4 border-t border-line pt-4">
              <Small label="Invoices" value={billed.length} />
              <Small label="Owes in total" value={money(owed)} />
              {delays.length ? <Small label="Usually pays" value={lateWords(Math.round(delays.reduce((n, v) => n + v, 0) / delays.length))} /> : null}
            </div>
          ) : null}
        </BillingSection>
      </Card>

      <PaymentModal isOpen={dialog === 'pay'} onClose={() => setDialog(null)} invoice={i} onSave={async (body) => { await service.addPayment(id, body); await load(); setDone('Payment saved.') }} />
      <SendInvoiceModal isOpen={dialog === 'send' || dialog === 'remind'} onClose={() => setDialog(null)} invoice={i} reminder={dialog === 'remind'} onSend={async (body) => { const words = await sendInvoiceWithPdf(service, i, settings.data, body); await load(); setDone(words) }} />
      <ConfirmModal isOpen={dialog === 'cancel'} onClose={() => setDialog(null)} title="Cancel this invoice?" text="It stays in the list as cancelled and no longer counts as money owed." yes="Cancel invoice" no="Keep it" onYes={() => act('cancel', () => service.updateInvoice(id, { status: 'CANCELLED' }), 'Invoice cancelled.')} />
      <ConfirmModal isOpen={dialog === 'delete'} onClose={() => setDialog(null)} title={`Delete ${i.invoiceNumber}?`} text="The invoice is gone for good. To keep a record, cancel it instead." yes="Delete invoice" onYes={async () => { try { await service.removeInvoice(id); router.push(base) } catch (e) { setError(e?.message || 'Could not delete the invoice') } }} />
      <ConfirmModal isOpen={Boolean(dialog?.payment)} onClose={() => setDialog(null)} title="Remove this payment?" text={`${dialog?.payment ? money(dialog.payment.amount) : ''} goes back to what is still to be paid.`} yes="Remove payment" onYes={() => act('unpay', () => service.removePayment(id, dialog.payment.id), 'Payment removed.')} />
    </BillingDetail>
  )
}

const lateWords = (n) => (n > 0 ? `${n} days late` : n < 0 ? `${-n} days early` : 'On time')
const Small = ({ label, value }) => <div className="min-w-0"><p className="text-xs text-ink-2">{label}</p><p className="mt-0.5 truncate text-[13px] font-semibold tabular-nums text-ink">{value}</p></div>

/** One question, two answers, for things that cannot easily be undone. */
export function ConfirmModal({ isOpen, onClose, title, text, yes, no = 'Cancel', onYes, icon = Trash2 }) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} icon={icon} size="sm">
      <p className="text-sm text-ink-2">{text}</p>
      <Modal.Footer>
        <Button variant="secondary" rounded="pill" onClick={onClose}>{no}</Button>
        <Button variant="danger" rounded="pill" loading={busy} onClick={async () => { setBusy(true); try { await onYes() } finally { setBusy(false); onClose() } }}>{yes}</Button>
      </Modal.Footer>
    </Modal>
  )
}
