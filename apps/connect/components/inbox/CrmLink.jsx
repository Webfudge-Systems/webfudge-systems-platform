'use client'

import { useState } from 'react'
import { getAppUrl } from '@webfudge/utils'
import { inboxApi } from '../../lib/api'

const btn = 'rounded-lg px-2.5 py-1 text-xs font-medium disabled:opacity-50'
const dark = `${btn} bg-gray-900 text-white dark:bg-neutral-100 dark:text-neutral-900`
const ghost = `${btn} border border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-neutral-700 dark:text-neutral-300`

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
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400">Grow</h3>
      {lead ? (
        <p className="text-sm">Lead: <a className="font-medium text-orange-600 hover:underline" href={`${crm}/sales/lead-companies/${lead.id}`} target="_blank" rel="noreferrer">{lead.companyName}</a>{lead.status ? <span className="ml-1 text-xs text-gray-500">{lead.status}</span> : null}</p>
      ) : <p className="text-sm text-gray-500">Not linked to a Grow lead.</p>}
      {deal ? (
        <p className="mt-1 text-sm">Deal: <a className="font-medium text-orange-600 hover:underline" href={`${crm}/sales/deals/${deal.id}`} target="_blank" rel="noreferrer">{deal.name}</a><span className="ml-1 text-xs text-gray-500">{deal.stage}</span></p>
      ) : null}
      {canLead ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {!lead ? <button disabled={busy} onClick={() => run(() => inboxApi.crmCreateLead(conv.id))} className={dark}>Create lead</button> : null}
          {canDeal && !deal ? <button disabled={busy} onClick={() => run(() => inboxApi.crmCreateDeal(conv.id))} className={dark}>Create deal</button> : null}
          <button disabled={busy} onClick={() => setOpen((v) => !v)} className={ghost}>{lead ? 'Relink' : 'Link existing'}</button>
        </div>
      ) : <p className="mt-2 text-xs text-gray-400">You have read-only access to Grow.</p>}
      {open && canLead ? (
        <div className="mt-2 space-y-2">
          <form onSubmit={search} className="flex gap-1.5">
            <input aria-label="Search Grow" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Name, phone or email" className="min-w-0 flex-1 rounded-lg border border-gray-200 px-2 py-1 text-sm dark:border-neutral-700 dark:bg-neutral-900" />
            <button disabled={busy || term.trim().length < 2} className={dark}>Search</button>
          </form>
          {found ? [['leads', 'Leads', (r) => ({ leadCompanyId: r.id })], ['contacts', 'Contacts', (r) => (r.leadCompanyId ? { leadCompanyId: r.leadCompanyId } : null)], ['deals', 'Deals', (r) => ({ dealId: r.id })]].map(([k, label, pick]) => (found[k]?.length ? (
            <div key={k}>
              <p className="text-[11px] font-semibold uppercase text-gray-400">{label}</p>
              <ul className="space-y-1">{found[k].map((r) => { const target = pick(r); return (
                <li key={r.id}><button disabled={busy || !target} onClick={() => link(target)} title={target ? 'Link this chat' : 'This contact has no lead'} className="w-full truncate rounded-lg border border-gray-200 px-2 py-1 text-left text-sm hover:bg-gray-50 disabled:opacity-50 dark:border-neutral-800">{r.name}{r.stage ? ` · ${r.stage}` : ''}</button></li>) })}</ul>
            </div>) : null)) : null}
          {found && !found.leads.length && !found.contacts.length && !found.deals.length ? <p className="text-sm text-gray-500">No matches.</p> : null}
        </div>
      ) : null}
      {err ? <p role="alert" className="mt-2 text-xs text-red-600">{err}</p> : null}
    </section>
  )
}
