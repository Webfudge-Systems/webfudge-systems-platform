'use client'

import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { ChevronDown, Download, Palette, Pencil, Plus, Trash2, UserPlus } from 'lucide-react'
import { Button } from '../Button'
import { Card } from '../Card'
import { InlineNotice } from '../InlineNotice'
import { Input } from '../Input'
import { Modal } from '../Modal'
import { SegmentedControl } from '../SegmentedControl'
import { Select } from '../Select'
import { Textarea } from '../Textarea'
import { CURRENCIES, GST_RATES, INVOICE_KINDS, billingMoney, blankLine, draftToDoc, draftTotals, isGstin, lineAmount, plusDays, usedLines } from './billing'
import { CustomerModal } from './CustomerModal'
import { DocumentPreview } from './DocumentPaper'
import { downloadDocumentPdf } from './downloadPdf'
import { BillingSection, Disclosure, ItemInput } from './parts'
import { IconButton, ProposalSections } from './ProposalSections'
import { TemplateModal } from './TemplatePicker'
import { TEMPLATES } from './templates'

// Narrow number fields: no up and down arrows, so the whole number stays in view.
const SLIM = '!px-2.5 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none'
const partyLine = (p) => [p.company && p.name ? p.name : '', p.email, p.phone, p.gstin ? `GSTIN\u00a0${p.gstin}` : '', p.address?.replace(/\n/g, ', ')].filter(Boolean).join(' · ')

/** The customer's details go onto the draft; their usual currency and days to pay come along. */
export function applyCustomer(d, c) {
  return {
    ...d, customer: c.lead ? null : c.id, clientId: c.clientId || null, leadId: c.lead || null,
    to: { name: c.name && c.name !== c.company ? c.name : '', company: c.company || '', email: c.email || '', phone: c.phone || '', address: c.billingAddress || '', gstin: c.gstin || '' },
    ...(d.kind === 'invoice' ? { currency: c.currency || d.currency, dueDate: d.date ? plusDays(d.date, c.paymentTermsDays ?? 15) : d.dueDate, shipTo: c.shippingAddress ? { name: c.company || c.name || '', address: c.shippingAddress } : null } : {}),
  }
}

/** Name, address and numbers of one side of the document, for this document only. */
function PartyModal({ isOpen, onClose, title, subtitle, party, shipTo, withShipping, withPerson, onApply }) {
  const [f, setF] = useState(party)
  const [ship, setShip] = useState(shipTo?.address || '')
  useEffect(() => { if (isOpen) { setF(party); setShip(shipTo?.address || '') } }, [isOpen, party, shipTo])
  const bind = (k) => ({ value: f[k] || '', onChange: (e) => setF((x) => ({ ...x, [k]: e.target.value })) })
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} subtitle={subtitle} icon={Pencil} size="lg">
      <form onSubmit={(e) => { e.preventDefault(); onApply(f, ship.trim() ? { name: shipTo?.name || f.company || f.name || '', address: ship } : null); onClose() }} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {withPerson ? <Input label="Business name" {...bind('name')} /> : <Input label="Company" {...bind('company')} />}
          {withPerson ? <Input label="Prepared by" {...bind('person')} /> : <Input label="Contact name" {...bind('name')} />}
          <Input label="Email" type="email" {...bind('email')} />
          <Input label="Phone" {...bind('phone')} />
          <Input label="GSTIN" containerClassName="sm:col-span-2" {...bind('gstin')} />
          <div className={withShipping ? '' : 'sm:col-span-2'}><Textarea label="Address" rows={3} {...bind('address')} /></div>
          {withShipping ? <Textarea label="Ship to (if different)" rows={3} value={ship} onChange={(e) => setShip(e.target.value)} /> : null}
        </div>
        <Modal.Footer>
          <Button type="button" variant="secondary" rounded="pill" onClick={onClose}>Cancel</Button>
          <Button type="submit" rounded="pill">Done</Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}

function LineRow({ line, draft, products, only, withDiscount, onChange, onPick, onRemove }) {
  const [open, setOpen] = useState(Boolean(line.description || line.hsnSac))
  const rates = [...new Set([...GST_RATES, Number(line.taxRate) || 0])].sort((a, b) => a - b)
  return (
    <div className="rounded-ctl bg-canvas p-3">
      <div className="flex items-center gap-2">
        <ItemInput value={line.name} products={products} currency={draft.currency} onChange={(name) => onChange({ name, productId: null })} onPick={onPick} />
        <IconButton label="Remove item" icon={Trash2} disabled={only} onClick={onRemove} />
      </div>
      <div className="mt-2 flex items-center gap-2">
        <Input containerClassName="w-14 shrink-0" className={SLIM} type="number" min="0" step="any" aria-label="Quantity" title="Quantity" value={line.qty} onChange={(e) => onChange({ qty: e.target.value })} />
        <Input containerClassName="min-w-[5.5rem] flex-1" className={SLIM} type="number" min="0" step="any" aria-label="Price" placeholder="Price" value={line.rate} onChange={(e) => onChange({ rate: e.target.value })} />
        {withDiscount ? <Input containerClassName="w-[4.25rem] shrink-0" className={SLIM} type="number" min="0" max="100" step="any" aria-label="Discount percent" placeholder="% off" value={line.discountPct} onChange={(e) => onChange({ discountPct: e.target.value })} /> : null}
        <div className="w-[6.5rem] shrink-0"><Select aria-label="Tax" value={String(Number(line.taxRate) || 0)} onChange={(v) => onChange({ taxRate: Number(v) })} allowEmpty={false} menuPortal options={rates.map((r) => ({ value: String(r), label: r ? `${draft.taxLabel || 'GST'} ${r}%` : 'No tax' }))} /></div>
        <span className="min-w-[5.25rem] flex-1 truncate text-right text-[13px] font-semibold tabular-nums text-ink">{billingMoney(lineAmount(line), draft.currency)}</span>
        <IconButton label={open ? 'Hide description and HSN' : 'Add description and HSN'} icon={ChevronDown} className={open ? 'rotate-180' : ''} onClick={() => setOpen(!open)} />
      </div>
      {open ? (
        <div className="fudge-fade mt-2 flex gap-2">
          <Input aria-label="Description" placeholder="Description" value={line.description} onChange={(e) => onChange({ description: e.target.value })} />
          <Input containerClassName="w-28 shrink-0" aria-label="HSN or SAC" placeholder="HSN/SAC" value={line.hsnSac} onChange={(e) => onChange({ hsnSac: e.target.value })} />
          <Input containerClassName="w-20 shrink-0" aria-label="Unit" placeholder="Unit" value={line.unit} onChange={(e) => onChange({ unit: e.target.value })} />
        </div>
      ) : null}
    </div>
  )
}

/**
 * Makes or changes an invoice, a quote or a proposal: a short form on the left, the real document on the right.
 *
 * - Header: the app's page header. `header` goes to it (title, breadcrumb).
 * - customers: [{ id, name, company, … }], plus leads as { id: 'lead-3', lead: 3, … }
 * - lineFrom(product, draft): the line(s) a picked product becomes (price books, bundles)
 * - notice(draft): an extra hint or null. kindSwitch({ draft, setDraft }): what sits above the form.
 * - onSave(draft, { send }): saves and moves on; throws to show a message.
 */
export function BillingEditor({ Header, header, initial, settings = {}, canSaveDefault, saveDefaultDesign, customers = [], grow, saveCustomer, products = [], lineFrom, notice, extra, kindSwitch, editing, saveLabel, canSend, onSave, onCancel }) {
  const [draft, setDraft] = useState(initial)
  const [people, setPeople] = useState(customers)
  const [dialog, setDialog] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [view, setView] = useState('edit')
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }))
  const invoice = draft.kind === 'invoice'
  const proposal = draft.kind === 'proposal'
  const totals = useMemo(() => draftTotals(draft), [draft])
  const late = useDeferredValue(draft)
  const doc = useMemo(() => draftToDoc(late, settings), [late, settings])
  const chosen = draft.leadId ? `lead-${draft.leadId}` : draft.customer || ''
  const options = useMemo(() => people.map((c) => ({ value: String(c.id), label: `${c.company || c.name}${c.company && c.name && c.name !== c.company ? `, ${c.name}` : ''}${c.lead ? ' (lead)' : ''}` })), [people])
  const named = Boolean(draft.to.company || draft.to.name)
  const hint = notice?.(draft)

  const setLine = (key, patch) => setDraft((d) => ({ ...d, lines: d.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }))
  const pickProduct = (key, p) => setDraft((d) => {
    const made = lineFrom ? lineFrom(p, d) : { productId: p.id, name: p.name, description: p.description || '', hsnSac: p.hsnSac || '', unit: /^nos$/i.test(p.unit || '') ? '' : p.unit || '', rate: String(Number(p.unitPrice) || 0), taxRate: Number(p.gstRate) || 0 }
    return { ...d, lines: d.lines.flatMap((l) => (l.key !== key ? [l] : Array.isArray(made) ? made.map((m) => ({ ...blankLine(d.defaultTax), ...m })) : [{ ...l, ...made }])) }
  })

  const fail = (message) => { setError(message); setView('edit'); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const save = async (send) => {
    if (!named) return fail(`Choose ${invoice ? 'a customer' : 'who this is for'} first.`)
    if (!usedLines(draft.lines).length) return fail(proposal ? 'Add at least one part of the work.' : 'Add at least one item.')
    if (usedLines(draft.lines).some((l) => !String(l.name).trim())) return fail('One item has a price but no name.')
    if (draft.to.gstin && !isGstin(draft.to.gstin)) return fail(`The ${invoice ? "customer's" : "client's"} GSTIN looks wrong. It has 15 characters, like 27ABCDE1234F1Z5.`)
    if (send && !draft.to.email) return fail('Add an email address to send this.')
    setError('')
    setBusy(send ? 'send' : 'save')
    try { await onSave(draft, { send }) } catch (e) { setBusy(''); fail(e?.message || 'Could not save. Please try again.') }
    return undefined
  }
  const download = async () => {
    setBusy('pdf')
    try { await downloadDocumentPdf({ doc, template: draft.template, accent: draft.accent }) } catch { setError('Could not make the PDF. Please try again.') } finally { setBusy('') }
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      <Header
        {...header}
        actions={<>
          <Button variant="secondary" rounded="pill" onClick={onCancel}>Cancel</Button>
          {canSend ? <Button variant="secondary" rounded="pill" loading={busy === 'save'} disabled={Boolean(busy)} onClick={() => save(false)}>Save draft</Button> : null}
          <Button rounded="pill" loading={busy === (canSend ? 'send' : 'save')} disabled={Boolean(busy)} onClick={() => save(Boolean(canSend))}>{canSend ? 'Save and send' : saveLabel || (editing ? 'Save changes' : 'Save draft')}</Button>
        </>}
      />
      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
      <SegmentedControl className="lg:!hidden" aria-label="Form or preview" value={view} onChange={setView} options={[{ value: 'edit', label: 'Form' }, { value: 'preview', label: 'Preview' }]} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Card className={view === 'edit' ? '' : 'hidden lg:block'}>
          <div className="space-y-7">
            {kindSwitch?.({ draft, setDraft })}
            <BillingSection title={invoice ? 'Bill to' : 'For'} action={saveCustomer ? <Button type="button" variant="ghost" size="sm" rounded="pill" className="-mr-3" onClick={() => setDialog('customer')}><UserPlus className="mr-1.5 h-4 w-4" aria-hidden />New customer</Button> : null}>
              <Select aria-label={invoice ? 'Customer' : 'Client or lead'} value={String(chosen)} options={options} searchable menuPortal allowEmpty placeholder={named && !chosen ? draft.to.company || draft.to.name : invoice ? 'Choose a customer' : 'Choose a client or lead'} onChange={(v) => { const c = people.find((x) => String(x.id) === v); if (c) setDraft((d) => applyCustomer(d, c)) }} />
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 text-xs leading-relaxed text-ink-2">{named ? partyLine(draft.to) || 'No contact details yet' : 'Their details fill in by themselves.'}</p>
                <button type="button" onClick={() => setDialog('to')} className="shrink-0 text-xs font-semibold text-accent hover:underline">{named ? 'Change details' : 'Type them in'}</button>
              </div>
            </BillingSection>

            <BillingSection>
              {invoice ? null : <Input label="Title" placeholder={proposal ? 'Website redesign' : `Quote for ${draft.to.company || 'the client'}`} value={draft.title} onChange={(e) => set({ title: e.target.value })} />}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Input label="Number" placeholder="Next in line" containerClassName="col-span-2 sm:col-span-1" value={draft.number} onChange={(e) => set({ number: e.target.value })} />
                <Input label="Date" type="date" value={draft.date || ''} onChange={(e) => set({ date: e.target.value })} />
                <Input label={invoice ? 'Due' : 'Valid until'} type="date" value={draft.dueDate || ''} onChange={(e) => set({ dueDate: e.target.value })} />
              </div>
            </BillingSection>

            {proposal ? <ProposalSections draft={draft} setDraft={setDraft} /> : (
              <BillingSection title="Items">
                <div className="space-y-2">
                  {draft.lines.map((l) => (
                    <LineRow key={l.key} line={l} draft={draft} products={products} only={draft.lines.length === 1} withDiscount={!invoice} onChange={(patch) => setLine(l.key, patch)} onPick={(p) => pickProduct(l.key, p)} onRemove={() => set({ lines: draft.lines.filter((x) => x.key !== l.key) })} />
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button type="button" variant="ghost" size="sm" rounded="pill" className="-ml-3" onClick={() => set({ lines: [...draft.lines, blankLine(draft.defaultTax)] })}><Plus className="mr-1.5 h-4 w-4" aria-hidden />Add item</Button>
                  {invoice && draft.discount === '' ? <Button type="button" variant="ghost" size="sm" rounded="pill" className="-mr-3" onClick={() => set({ discount: '0' })}>Add discount</Button> : null}
                </div>
                <dl className="ml-auto w-full max-w-xs space-y-1.5 pt-1 text-[13px]">
                  {totals.tax || totals.discount ? <Total label="Subtotal" value={billingMoney(totals.subtotal, draft.currency)} /> : null}
                  {invoice && draft.discount !== '' ? (
                    <div className="flex items-center justify-between gap-3"><dt className="text-ink-2">Discount</dt><dd><Input type="number" min="0" step="any" aria-label="Discount amount" containerClassName="w-28" className="h-8 text-right" value={draft.discount} onChange={(e) => set({ discount: e.target.value })} /></dd></div>
                  ) : null}
                  {totals.taxes.map((t) => <Total key={t.label} label={t.label} value={billingMoney(t.amount, draft.currency)} />)}
                  <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2 text-ink"><dt className="font-semibold">Total</dt><dd className="text-lg font-semibold tabular-nums">{billingMoney(totals.total, draft.currency)}</dd></div>
                </dl>
                {hint ? <InlineNotice tone="warning">{hint}</InlineNotice> : null}
              </BillingSection>
            )}

            <Disclosure title="Notes and terms" hint={draft.notes || draft.terms || 'Optional'}>
              <Textarea label="Notes" rows={2} placeholder="Thank you for your business" value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
              <Textarea label={invoice ? 'Terms' : 'Payment terms'} rows={2} value={draft.terms} onChange={(e) => set({ terms: e.target.value })} />
            </Disclosure>
            <Disclosure title="More options" hint={[draft.currency, draft.from.name].filter(Boolean).join(', ')}>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {invoice ? <Select label="Document" value={draft.documentType} onChange={(v) => set({ documentType: v })} allowEmpty={false} menuPortal options={Object.entries(INVOICE_KINDS).map(([value, label]) => ({ value, label }))} /> : null}
                <Select label="Currency" value={draft.currency} onChange={(v) => set({ currency: v })} allowEmpty={false} menuPortal options={CURRENCIES} />
                {extra?.({ draft, set, setDraft })}
              </div>
              <div className="flex items-center justify-between gap-3 rounded-ctl bg-canvas px-3.5 py-3">
                <div className="min-w-0"><p className="text-[13px] font-semibold text-ink">{draft.from.name || 'Your business details'}</p><p className="truncate text-xs text-ink-2">{partyLine({ ...draft.from, company: '', name: draft.from.person }) || 'No details yet'}</p></div>
                <Button type="button" variant="secondary" size="sm" rounded="pill" onClick={() => setDialog('from')}>Change</Button>
              </div>
            </Disclosure>
          </div>
        </Card>

        <div className={`lg:sticky lg:top-20 ${view === 'preview' ? '' : 'hidden lg:block'}`}>
          <PreviewPanel doc={doc} template={draft.template} accent={draft.accent} onDesign={() => setDialog('design')} onDownload={download} downloading={busy === 'pdf'} disabled={Boolean(busy)} />
        </div>
      </div>

      {saveCustomer ? <CustomerModal isOpen={dialog === 'customer'} onClose={() => setDialog(null)} grow={grow} save={saveCustomer} onSaved={(c) => { setPeople((x) => [c, ...x]); setDraft((d) => applyCustomer(d, c)) }} /> : null}
      <PartyModal isOpen={dialog === 'to'} onClose={() => setDialog(null)} title={invoice ? 'Customer details' : 'Client details'} subtitle="For this document only. The saved customer stays as it is." party={draft.to} shipTo={draft.shipTo} withShipping={invoice} onApply={(to, shipTo) => set({ to, shipTo })} />
      <PartyModal isOpen={dialog === 'from'} onClose={() => setDialog(null)} title="Your details" subtitle="For this document only." party={draft.from} withPerson onApply={(from) => set({ from })} />
      <TemplateModal isOpen={dialog === 'design'} onClose={() => setDialog(null)} doc={doc} template={draft.template} accent={draft.accent} canSaveDefault={canSaveDefault} onApply={async (pick, asDefault) => { set(pick); if (asDefault) await saveDefaultDesign?.(pick) }} />
    </div>
  )
}

const Total = ({ label, value }) => <div className="flex justify-between gap-3"><dt className="text-ink-2">{label}</dt><dd className="tabular-nums text-ink">{value}</dd></div>

/** The document on a quiet panel, with its design and download buttons. */
export function PreviewPanel({ doc, template, accent, onDesign, onDownload, downloading, disabled, title = 'Preview', children }) {
  return (
    <section className="overflow-hidden rounded-card bg-canvas-2/70" aria-label={title}>
      <div className="flex items-center justify-between gap-2 py-2.5 pl-5 pr-2.5">
        <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
        <div className="flex items-center gap-1">
          {onDesign ? <Button type="button" variant="ghost" size="sm" rounded="pill" onClick={onDesign}><Palette className="mr-1.5 h-4 w-4" aria-hidden />{TEMPLATES[template]?.label || 'Design'}</Button> : null}
          {onDownload ? <Button type="button" variant="ghost" size="sm" rounded="pill" loading={downloading} disabled={disabled} onClick={onDownload}><Download className="mr-1.5 h-4 w-4" aria-hidden />PDF</Button> : null}
        </div>
      </div>
      <div className="max-h-[calc(100vh-9.5rem)] overflow-y-auto px-5 pb-5 [scrollbar-width:thin]">
        {children || <div className="overflow-hidden rounded-lg shadow-card"><DocumentPreview doc={doc} template={template} accent={accent} /></div>}
      </div>
    </section>
  )
}
