'use client'

import { useState } from 'react'
import { ChevronDown, Plus, Trash2 } from 'lucide-react'
import { clsx } from 'clsx'
import { Button } from '../Button'
import { Input } from '../Input'
import { Textarea } from '../Textarea'
import { billingMoney, draftTotals, withModules } from './billing'
import { BillingSection, Disclosure } from './parts'

const count = (list, one, many) => (list.length ? `${list.length} ${list.length === 1 ? one : many}` : 'None yet')
const lines = (v) => (Array.isArray(v) ? v.join('\n') : '')
const split = (v) => (v ? v.split('\n') : [])

/** One priced part of the work: name and price in view, the details a click away. */
function ModuleRow({ m, only, onChange, onRemove }) {
  const [open, setOpen] = useState(Boolean(m.deliverables || m.acceptanceCriteria))
  return (
    <div className="rounded-ctl bg-canvas p-3">
      <div className="flex items-center gap-2">
        <Input aria-label="Part of the work" placeholder="Part of the work" value={m.name || ''} onChange={(e) => onChange({ name: e.target.value })} />
        <Input containerClassName="w-32 shrink-0" type="number" min="0" step="any" aria-label="Price" placeholder="Price" className="text-right" value={m.price ?? ''} onChange={(e) => onChange({ price: e.target.value })} />
        <IconButton label={open ? 'Hide details' : 'Show details'} icon={ChevronDown} className={open ? 'rotate-180' : ''} onClick={() => setOpen(!open)} />
        <IconButton label="Remove" icon={Trash2} disabled={only} onClick={onRemove} />
      </div>
      {open ? (
        <div className="fudge-fade mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Textarea rows={3} aria-label="What is included" placeholder="What is included" value={m.deliverables || ''} onChange={(e) => onChange({ deliverables: e.target.value })} />
          <Textarea rows={3} aria-label="Done when" placeholder="Done when…" value={m.acceptanceCriteria || ''} onChange={(e) => onChange({ acceptanceCriteria: e.target.value })} />
        </div>
      ) : null}
    </div>
  )
}

export function IconButton({ label, icon: Icon, className, ...props }) {
  return (
    <Button type="button" variant="ghost" size="sm" rounded="pill" aria-label={label} title={label} className="!px-2 shrink-0" {...props}>
      <Icon className={clsx('h-4 w-4 transition-transform duration-200', className)} aria-hidden />
    </Button>
  )
}

/** The parts of a proposal or statement of work, between the client and the notes. */
export function ProposalSections({ draft, setDraft }) {
  const p = draft.proposal
  const set = (patch) => setDraft((d) => ({ ...d, proposal: { ...d.proposal, ...patch } }))
  const modules = p.modules.length ? p.modules : [{ name: '', price: '' }]
  const setModules = (next) => setDraft((d) => withModules(d, next))
  const edit = (list, i, patch) => list.map((x, j) => (j === i ? { ...x, ...patch } : x))
  const total = draftTotals(draft).total
  const share = p.milestones.reduce((n, m) => n + (Number(m.paymentPercent) || 0), 0)
  const listField = (key, label, placeholder) => <Textarea label={label} rows={4} placeholder={placeholder} value={lines(p[key])} onChange={(e) => set({ [key]: split(e.target.value) })} />
  return (
    <>
      <BillingSection title="Project">
        <Textarea rows={3} aria-label="Overview" placeholder="What the client needs and what you will do about it" value={p.overview} onChange={(e) => set({ overview: e.target.value })} />
      </BillingSection>
      <BillingSection title="Work and price" action={<span className="text-sm font-semibold tabular-nums text-ink">{billingMoney(total, draft.currency, 0)}</span>}>
        <div className="space-y-2">
          {modules.map((m, i) => <ModuleRow key={m.id ?? i} m={m} only={modules.length === 1} onChange={(patch) => setModules(edit(modules, i, patch))} onRemove={() => setModules(modules.filter((_, j) => j !== i))} />)}
        </div>
        <Button type="button" variant="ghost" size="sm" rounded="pill" className="-ml-3" onClick={() => setModules([...modules, { id: `n${Date.now()}`, name: '', price: '', deliverables: '', acceptanceCriteria: '' }])}><Plus className="mr-1.5 h-4 w-4" aria-hidden />Add part</Button>
      </BillingSection>
      <Disclosure title="Timeline and payments" hint={p.timeline || count(p.milestones, 'milestone', 'milestones')} defaultOpen={p.milestones.length > 0}>
        <Input label="Timeline" placeholder="6 to 8 weeks from the first payment" value={p.timeline} onChange={(e) => set({ timeline: e.target.value })} />
        <div className="space-y-2">
          {p.milestones.map((m, i) => (
            <div key={m.id ?? i} className="flex flex-wrap items-center gap-2 rounded-ctl bg-canvas p-3">
              <Input containerClassName="min-w-[9rem] flex-1" aria-label="Milestone" placeholder="Milestone" value={m.name || ''} onChange={(e) => set({ milestones: edit(p.milestones, i, { name: e.target.value }) })} />
              <Input containerClassName="min-w-[9rem] flex-1" aria-label="What happens" placeholder="What happens" value={m.description || ''} onChange={(e) => set({ milestones: edit(p.milestones, i, { description: e.target.value }) })} />
              <Input containerClassName="w-20" type="number" min="0" max="100" aria-label="Share of the price in percent" placeholder="%" value={m.paymentPercent ?? ''} onChange={(e) => set({ milestones: edit(p.milestones, i, { paymentPercent: e.target.value }) })} />
              <IconButton label="Remove milestone" icon={Trash2} onClick={() => set({ milestones: p.milestones.filter((_, j) => j !== i) })} />
            </div>
          ))}
          <div className="flex items-center justify-between gap-3">
            <Button type="button" variant="ghost" size="sm" rounded="pill" className="-ml-3" onClick={() => set({ milestones: [...p.milestones, { id: `n${Date.now()}`, name: '', description: '', paymentPercent: '' }] })}><Plus className="mr-1.5 h-4 w-4" aria-hidden />Add milestone</Button>
            {share ? <span className={clsx('text-xs', share === 100 ? 'text-ink-2' : 'text-sand-ink')}>{share}% of the price{share === 100 ? '' : ', should add up to 100%'}</span> : null}
          </div>
        </div>
      </Disclosure>
      <Disclosure title="Scope details" hint="What is and is not included">
        <p className="text-xs text-ink-2">One point per line. Empty ones are left off the document.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {listField('handover', 'What they receive', 'Live website\nUser guide')}
          {listField('outOfScope', 'Not included', 'Content writing')}
          {listField('assumptions', 'Assumptions', 'Client shares content in week 1')}
          {listField('security', 'Security', 'HTTPS on every page')}
          <Input label="Rate for extra work" type="number" min="0" step="any" value={p.changeRate ?? ''} onChange={(e) => set({ changeRate: e.target.value })} />
          <Input label="Charged" placeholder="per hour" value={p.changeUnit} onChange={(e) => set({ changeUnit: e.target.value })} />
          <Input label="Free bug fixes, in days" type="number" min="0" value={p.warrantyDays ?? ''} onChange={(e) => set({ warrantyDays: e.target.value })} />
          <Input label="Tax note" placeholder="18% GST extra" value={p.taxInfo} onChange={(e) => set({ taxInfo: e.target.value })} />
        </div>
        <Textarea label="Next steps" rows={2} placeholder="Reply to this email to approve, then pay the first milestone" value={p.acceptance} onChange={(e) => set({ acceptance: e.target.value })} />
      </Disclosure>
    </>
  )
}
