'use client'

import { useEffect, useState } from 'react'
import { Button, Input, ListSkeleton } from '@webfudge/ui'
import { inboxApi } from '../../lib/api'
import { contactName } from '../../lib/inbox'
import { Chip } from './bits'
import CrmLink from './CrmLink'
import AiSummary from './AiSummary'
import AdSource from './AdSource'

const money = (v) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Number(v) || 0)

/** Read-only Grow data (contact, lead score, deals) via the permission-checked context endpoint. */
export default function SidePanel({ conv, onTags }) {
  const [ctx, setCtx] = useState(null)
  const [tag, setTag] = useState('')
  useEffect(() => {
    let live = true
    setCtx(null)
    inboxApi.context(conv.id).then((r) => live && setCtx(r.data)).catch(() => live && setCtx({ access: {}, deals: [] }))
    return () => { live = false }
  }, [conv.id])
  const c = ctx?.contact || conv.contact
  return (
    <aside aria-label="Contact" className="h-full space-y-5 overflow-y-auto bg-white p-4">
      <div>
        <h2 className="text-base font-semibold">{contactName(c)}</h2>
        <p className="mt-0.5 text-sm text-ink-2">{c?.phone || c?.email || '—'}</p>
        {ctx?.leadCompany ? <p className="mt-1 text-xs text-ink-2">{ctx.leadCompany.companyName}</p> : null}
        <p className="mt-1 text-[11px] text-ink-3">{conv.channel?.name} · {conv.channel?.type}</p>
      </div>
      <CrmLink conv={conv} ctx={ctx} onChange={() => inboxApi.context(conv.id).then((r) => setCtx(r.data)).catch(() => {})} />
      <AdSource ctwa={conv.ctwa} />
      <AiSummary conv={conv} />
      <section>
        <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-3">Lead score</h3>
        {ctx?.leadScore ? (
          <div className="flex items-center gap-2"><span className="text-2xl font-semibold">{ctx.leadScore.aiScore ?? ctx.leadScore.score}</span>{ctx.leadScore.label ? <Chip tone="green">{ctx.leadScore.label}</Chip> : null}</div>
        ) : <p className="text-sm text-ink-2">{ctx && !ctx.access?.contacts ? 'No access to Grow contacts.' : 'Not linked to a lead.'}</p>}
      </section>
      <section>
        <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-3">Deals</h3>
        {!ctx ? <ListSkeleton rows={2} avatar={false} label="Loading deals" /> : ctx.deals.length ? (
          <ul className="space-y-1.5">{ctx.deals.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 rounded-ctl border border-line px-2.5 py-1.5 text-sm">
              <span className="truncate">{d.name}</span><span className="shrink-0 text-xs text-ink-2">{money(d.value)} · {d.stage}</span>
            </li>))}</ul>
        ) : <p className="text-sm text-ink-2">{ctx.access?.deals === false ? 'No access to Grow deals.' : 'No deals.'}</p>}
      </section>
      <section>
        <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-3">Tags</h3>
        <div className="flex flex-wrap gap-1.5">
          {(conv.tags || []).map((t) => (
            <Button key={t} onClick={() => onTags((conv.tags || []).filter((x) => x !== t))} aria-label={`Remove tag ${t}`} variant="ghost" rounded="pill" size="sm" className="!text-rose-ink">{t} ×</Button>
          ))}
        </div>
        <form className="mt-2 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const t = tag.trim().toLowerCase(); if (t) onTags([...(conv.tags || []), t]); setTag('') }}>
          <Input aria-label="Add tag" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Add tag" containerClassName="min-w-0 flex-1" />
          <Button rounded="pill" size="sm">Add</Button>
        </form>
      </section>
    </aside>
  )
}
