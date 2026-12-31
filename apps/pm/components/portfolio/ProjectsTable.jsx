'use client'

import Link from 'next/link'
import { Avatar, ProgressBar, Table, TableCellTitleSubtitle } from '@webfudge/ui'
import { HealthBadge, dayMonth } from '../shared'

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const short = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 })
const MARGIN_TONE = { below: 'text-rose-ink', near: 'text-sand-ink', ok: 'text-sage-ink' }

function Meter({ left, right, value, tone, label, note }) {
  return (
    <div className="min-w-[8.5rem]">
      <div className="mb-1.5 flex justify-between gap-3 whitespace-nowrap text-xs tabular-nums text-ink-2">
        <span className="font-medium text-ink">{left}</span>
        <span>{right}</span>
      </div>
      <ProgressBar value={value} label={false} size="sm" tone={tone} aria-label={label} />
      {note ? <p className="mt-1.5 whitespace-nowrap text-xs text-ink-2">{note}</p> : null}
    </div>
  )
}

function Plain({ text, note }) {
  return (
    <div className="text-ink-2">
      {text}
      {note ? <span className="mt-0.5 block text-xs">{note}</span> : null}
    </div>
  )
}

function Budget({ budget: b, name }) {
  if (!b) return <Plain text="No budget" />
  const used = b.type === 'hours' ? `${b.used} of ${b.budget} h` : `${short.format(b.used)} of ${short.format(b.budget)}`
  if (b.burn == null) return <Plain text={short.format(b.budget)} note="Needs an hourly rate" />
  return <Meter left={`${b.burn}% used`} right={used} value={b.burn} tone={b.burn > 100 ? 'danger' : b.burn >= 90 ? 'warning' : 'success'} label={`${name} budget used`} />
}

function Margin({ m }) {
  if (!m) return <span className="text-ink-3">–</span>
  if (m.marginPct == null) return <span className="whitespace-nowrap text-ink-2">Not invoiced yet</span>
  return (
    <div className="whitespace-nowrap" title={`Invoiced ${inr.format(m.revenue)}, cost ${inr.format(m.cost)}`}>
      <span className={`font-semibold tabular-nums ${MARGIN_TONE[m.status] || 'text-ink'}`}>{m.marginPct}%</span>
      <span className="block text-xs text-ink-2">target {m.targetMarginPct}%</span>
    </div>
  )
}

function Dates({ project: p }) {
  const next = p.milestones[0]
  if (!next && !p.endDate) return <Plain text="No dates" />
  return (
    <div className="w-36 text-sm">
      {p.endDate ? <span className="block whitespace-nowrap text-ink">Ends {dayMonth(p.endDate)}</span> : null}
      {next ? (
        <span className={`block text-xs ${next.overdue ? 'text-rose-ink' : 'text-ink-2'}`}>
          {next.name}, {next.overdue ? 'was due' : 'due'} {dayMonth(next.due)}
        </span>
      ) : null}
    </div>
  )
}

export default function ProjectsTable({ rows, marginById }) {
  return (
    <Table
      variant="modernEmbedded"
      keyField="id"
      data={rows}
      columns={[
        {
          key: 'name',
          label: 'Project',
          render: (_v, p) => (
            <Link href={`/projects/${p.slug || p.documentId || p.id}`} className="flex w-56 items-center gap-3" title={p.name}>
              <Avatar fallback={(p.name || 'P').charAt(0).toUpperCase()} alt={p.name} size="sm" className="shrink-0 bg-canvas text-ink-2" />
              <TableCellTitleSubtitle title={p.name} subtitle={[p.client?.name, p.manager?.name].filter(Boolean).join(' · ') || 'No client'} />
            </Link>
          ),
        },
        {
          key: 'health',
          className: '!px-3',
          headerClassName: '!px-3',
          label: 'Health',
          render: (_v, p) => (
            <div className="w-40">
              <HealthBadge value={p.health} />
              {p.healthReasons.length ? <p className="mt-1 text-xs text-ink-2">{p.healthReasons.slice(0, 2).join(' · ')}</p> : null}
            </div>
          ),
        },
        {
          key: 'complete',
          className: '!px-3',
          headerClassName: '!px-3',
          label: 'Work done',
          render: (_v, p) => {
            const hours = p.hoursLogged ? `${p.hoursLogged} h, ${p.billableHours} billable` : null
            if (p.complete == null) return <Plain text="No tasks" note={hours} />
            return <Meter left={`${p.complete}%`} right={`${p.tasks.done} of ${p.tasks.total} tasks`} value={p.complete} label={`${p.name} tasks done`} note={hours} />
          },
        },
        { key: 'budget', className: '!px-3', headerClassName: '!px-3', label: 'Budget', render: (_v, p) => <Budget budget={p.budget} name={p.name} /> },
        ...(marginById ? [{ key: 'margin', className: '!px-3', headerClassName: '!px-3', label: 'Margin', render: (_v, p) => <Margin m={marginById.get(p.id)} /> }] : []),
        { key: 'dates', label: 'Dates', render: (_v, p) => <Dates project={p} /> },
      ]}
    />
  )
}
