'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowUp, Check, FileText, Landmark, UserPlus } from 'lucide-react'
import {
  Avatar, Button, Card, DocumentPreview, HatchedBarChart, InlineNotice, NexaOrb, SegmentedControl, StepTile, TEMPLATES, Textarea, dueNote, invoiceToDoc, keepInvoiceIdea,
} from '@webfudge/ui'
import { invoicesApi } from '../lib/api'
import { axisMoney, byMonth, daysLate, isLate, isLive, isOpen, lastMonths, monthName, shortMoney, whoOf } from '../lib/format'
import { sampleDoc } from '../lib/sample'
import { CardHead } from './shared'

const SHOW = [{ value: 'billed', label: 'Invoiced' }, { value: 'received', label: 'Received' }]

/** Bars per month, one kind of money at a time. `received`: { 'YYYY-MM': amount }. Used on Home and Reports. */
export function MoneyChart({ invoices, received, currency, months = 6, className = 'h-56' }) {
  const [show, setShow] = useState('billed')
  const billed = useMemo(() => byMonth(invoices.filter((i) => isLive(i) && (i.currency || 'INR') === currency), (i) => i.invoiceDate, (i) => i.total), [invoices, currency])
  const from = show === 'billed' ? billed : received
  const data = lastMonths(months).map((m) => ({ name: monthName(m), value: from[m] || 0, tip: shortMoney(Math.round(from[m] || 0), currency) }))
  return (
    <Card>
      <CardHead title="Month by month" hint={currency === 'INR' ? '' : `In ${currency}`}>
        <SegmentedControl options={SHOW} value={show} onChange={setShow} aria-label="Show" />
      </CardHead>
      <div className={`relative ${className}`}>
        <HatchedBarChart key={show} fill data={data} formatValue={(v) => axisMoney(v, currency)} defaultActiveIndex={data.length - 1} />
      </div>
    </Card>
  )
}

/** Late invoices first, then the ones due this week. */
export function Reminders({ invoices, canWrite, onRemind, onOpen }) {
  const due = invoices.filter((i) => isOpen(i) && i.dueDate && daysLate(i) >= -7).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
  return (
    <Card>
      <CardHead title="Needs a reminder">
        {due.length > 4 ? <Link href="/invoices?status=overdue" className="text-xs font-medium text-ink-2 hover:text-ink">All {due.length}</Link> : null}
      </CardHead>
      {due.length ? (
        <ul className="fudge-rows divide-y divide-line">
          {due.slice(0, 4).map((i, n) => (
            <li key={i.id} style={{ '--i': n }} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <Avatar size="sm" alt="" fallback={whoOf(i).charAt(0).toUpperCase()} className="shrink-0" />
              <Link href={`/invoices/${i.id}`} className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{whoOf(i)}</p>
                <p className="truncate text-xs tabular-nums text-ink-2">{shortMoney(i.balanceDue, i.currency)} · <span className={isLate(i) ? 'font-medium text-rose-ink' : ''}>{dueNote(i)}</span></p>
              </Link>
              {canWrite ? <Button variant="secondary" size="sm" rounded="pill" aria-label={`Remind ${whoOf(i)}`} onClick={() => onRemind(i)}>Remind</Button> : <Button variant="ghost" size="sm" rounded="pill" onClick={() => onOpen(i)}>Open</Button>}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm leading-relaxed text-ink-2">Nobody is late, and nothing is due in the next 7 days.</p>}
    </Card>
  )
}

/** One sentence opens the invoice form, filled in and ready to check. */
export function DescribeInvoice() {
  const router = useRouter()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async () => {
    if (!text.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      keepInvoiceIdea(await invoicesApi.draftFromText(text.trim()))
      router.push('/invoices/new')
    } catch (e) {
      setError(e?.message || 'That could not be read. Please try again.')
      setBusy(false)
    }
  }
  return (
    <Card>
      <div className="flex items-center gap-3">
        <NexaOrb size="sm" state={busy ? 'thinking' : 'idle'} />
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">Describe an invoice</h2>
          <p className="text-xs text-ink-2">You check it before anything is saved.</p>
        </div>
      </div>
      <form className="relative mt-4" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Textarea
          aria-label="Describe an invoice" rows={4} resize="none" className="pb-14" maxLength={2000}
          placeholder="Website design for Acme, 2 pages at 15,000, due in 10 days"
          value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() } }}
        />
        <Button type="submit" variant="secondary" rounded="pill" className="absolute bottom-4 right-3 h-9 w-9 !p-0" aria-label="Fill in the invoice" title="Fill in the invoice" loading={busy} disabled={!text.trim()}>
          <ArrowUp className="h-4 w-4" aria-hidden />
        </Button>
      </form>
      {error ? <InlineNotice tone="error" className="mt-3">{error}</InlineNotice> : null}
    </Card>
  )
}

/** The newest invoice (or a sample) in the design in use and two others. */
export function DesignCard({ invoice, settings, canEdit }) {
  const doc = useMemo(() => (invoice ? invoiceToDoc(invoice, settings) : sampleDoc(settings)), [invoice, settings])
  const used = TEMPLATES[settings.pdfTemplate] ? settings.pdfTemplate : 'modern'
  const keys = [used, ...Object.keys(TEMPLATES).filter((k) => k !== used)].slice(0, 3)
  return (
    <Card>
      <CardHead title="Your design" hint={`New invoices use ${TEMPLATES[used].label}.`}>
        {canEdit ? <Link href="/settings?tab=design"><Button variant="secondary" size="sm" rounded="pill">Change</Button></Link> : null}
      </CardHead>
      <div className="grid grid-cols-3 gap-3">
        {keys.map((k) => (
          <div key={k}>
            <DocumentPreview doc={doc} template={k} accent={settings.pdfAccent} pages="first" className={`pointer-events-none rounded-lg bg-white ring-1 ${k === used ? 'ring-ink-3' : 'ring-line'}`} />
            <p className={`mt-1.5 text-xs ${k === used ? 'font-semibold text-ink' : 'text-ink-2'}`}>{TEMPLATES[k].label}</p>
          </div>
        ))}
      </div>
    </Card>
  )
}

/** What a new business sees instead of empty widgets. */
export function StartCard({ settings, canSettings, hasCustomers }) {
  const steps = [
    canSettings && { icon: Landmark, tint: 'sky', title: 'Add your business details', text: 'Your name, address and GSTIN are printed on every invoice.', href: '/settings', action: 'Add details', done: Boolean(settings.businessName && settings.businessAddress) },
    { icon: UserPlus, tint: 'sand', title: 'Add a customer', text: 'Save who you bill once, then pick them from a list.', href: '/customers?new=1', action: 'Add customer', done: hasCustomers },
    { icon: FileText, tint: 'accent', title: 'Make your first invoice', text: 'Send it by email or download it as a PDF.', href: '/invoices/new', action: 'New invoice', done: false },
  ].filter(Boolean)
  const next = steps.findIndex((s) => !s.done)
  return (
    <Card>
      <CardHead title="Get ready to send your first invoice" hint={`${steps.length} short steps. You can do them in any order.`} />
      <ol className="divide-y divide-line">
        {steps.map((s, n) => (
          <li key={s.title} className="flex flex-wrap items-center gap-4 py-4 last:pb-0">
            <StepTile icon={s.done ? Check : s.icon} tint={s.done ? 'sage' : s.tint} />
            <div className="min-w-[12rem] flex-1">
              <p className="text-sm font-semibold text-ink">{s.title}</p>
              <p className="text-[13px] text-ink-2">{s.text}</p>
            </div>
            {s.done ? <span className="text-[13px] font-medium text-sage-ink">Done</span> : <Link href={s.href}><Button variant={n === next ? 'primary' : 'secondary'} rounded="pill">{s.action}</Button></Link>}
          </li>
        ))}
      </ol>
    </Card>
  )
}
