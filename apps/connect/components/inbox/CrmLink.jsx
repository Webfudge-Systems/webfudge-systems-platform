'use client'

import { useState } from 'react'
import { Button, Input } from '@webfudge/ui'
import { getAppUrl } from '@webfudge/utils'
import { inboxApi } from '../../lib/api'


/** C9: one-click lead / deal from the chat, link to an existing Grow record. Read-only without Grow write access. */
export default function CrmLink({ conv, ctx, onChange }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState('')
  const [found, setFound] = useState(null)
  if (!ctx) return null
  const lead = ctx.link?.lead
  const deal = ctx.link?.deal
  const canLead = ctx.canWrite?.leads
  const canDeal = ctx.canWrite?.leads && ctx.canWrite?.deals
  const crm = getAppUrl('crm')

  const run = async (fn) => {
    setBusy(true)
    setErr('')
    try { await fn(); await onChange() } catch (e) { setErr(e.message || 'Something went wrong') } finally { setBusy(false) }
  }
  const search = (e) => {
    e.preventDefault()
    run(async () => setFound(await inboxApi.crmSearch(term).then((r) => r.data)))
  }
  const link = (target) => run(async () => { await inboxApi.crmLink(conv.id, target); setOpen(false); setFound(null); setTerm('') })

  return (
    <section aria-label="Grow CRM">
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-3">Grow</h3>
      {lead ? (
        <p className="text-sm">Lead: <a className="font-medium text-accent hover:underline" href={`${crm}/sales/lead-companies/${lead.id}`} target="_blank" rel="noreferrer">{lead.companyName}</a>{lead.status ? <span className="ml-1 text-xs text-ink-2">{lead.status}</span> : null}</p>
      ) : <p className="text-sm text-ink-2">Not linked to a Grow lead.</p>}
      {deal ? (
        <p className="mt-1 text-sm">Deal: <a className="font-medium text-accent hover:underline" href={`${crm}/sales/deals/${deal.id}`} target="_blank" rel="noreferrer">{deal.name}</a><span className="ml-1 text-xs text-ink-2">{deal.stage}</span></p>
      ) : null}
      {canLead ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {!lead ? <Button disabled={busy} onClick={() => run(() => inboxApi.crmCreateLead(conv.id))} variant="secondary" rounded="pill">Create lead</Button> : null}
          {canDeal && !deal ? <Button disabled={busy} onClick={() => run(() => inboxApi.crmCreateDeal(conv.id))} variant="secondary" rounded="pill">Create deal</Button> : null}
          <Button disabled={busy} onClick={() => setOpen((v) => !v)} variant="secondary" rounded="pill">{lead ? 'Relink' : 'Link existing'}</Button>
        </div>
      ) : <p className="mt-2 text-xs text-ink-3">You have read-only access to Grow.</p>}
      {open && canLead ? (
        <div className="mt-2 space-y-2">
          <form onSubmit={search} className="flex gap-1.5">
            <Input aria-label="Search Grow" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Name, phone or email" containerClassName="min-w-0 flex-1" />
            <Button disabled={busy || term.trim().length < 2} variant="secondary" rounded="pill">Search</Button>
          </form>
          {found ? [['leads', 'Leads', (r) => ({ leadCompanyId: r.id })], ['contacts', 'Contacts', (r) => (r.leadCompanyId ? { leadCompanyId: r.leadCompanyId } : null)], ['deals', 'Deals', (r) => ({ dealId: r.id })]].map(([k, label, pick]) => (found[k]?.length ? (
            <div key={k}>
              <p className="text-[11px] font-semibold uppercase text-ink-3">{label}</p>
              <ul className="space-y-1">{found[k].map((r) => { const target = pick(r); return (
                <li key={r.id}><button disabled={busy || !target} onClick={() => link(target)} title={target ? 'Link this chat' : 'This contact has no lead'} className="w-full truncate rounded-ctl border border-line px-2 py-1 text-left text-sm hover:bg-canvas disabled:opacity-50">{r.name}{r.stage ? ` · ${r.stage}` : ''}</button></li>) })}</ul>
            </div>) : null)) : null}
          {found && !found.leads.length && !found.contacts.length && !found.deals.length ? <p className="text-sm text-ink-2">No matches.</p> : null}
        </div>
      ) : null}
      {err ? <p role="alert" className="mt-2 text-xs text-rose-ink">{err}</p> : null}
    </section>
  )
}
