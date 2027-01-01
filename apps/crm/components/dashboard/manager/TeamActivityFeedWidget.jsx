'use client'

import { useState, useEffect } from 'react'
import { DashboardInsightShell, PersonRow, ListSkeleton } from '@webfudge/ui'
import { fetchCrmActivityFeed } from '../../../lib/api/crmActivityService'

const LIMIT = 8

function formatWhen(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const diffMs = Date.now() - date.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  const diffHour = Math.floor(diffMin / 60)
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`
  if (diffHour < 24) return `${diffHour}h ago`
  return date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })
}

function actorName(actor) {
  if (!actor || typeof actor !== 'object') return 'Someone'
  const u = actor.username?.trim()
  const e = actor.email?.trim()
  if (u) return u
  if (e) return e.split('@')[0]
  return actor.id != null ? `User ${actor.id}` : 'Someone'
}

function actorInitials(actor) {
  const n = actorName(actor)
  const parts = n.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  return n.slice(0, 2).toUpperCase()
}

function parseMeta(meta) {
  if (meta == null) return null
  if (typeof meta === 'string') {
    try {
      return JSON.parse(meta)
    } catch {
      return null
    }
  }
  return typeof meta === 'object' ? meta : null
}

function entityLabel(row, meta) {
  return (
    meta?.entityName ||
    meta?.name ||
    meta?.title ||
    row?.subjectLabel ||
    row?.summary?.split("'")[1] ||
 ''
  )
}

function companyLabel(row, meta) {
  return meta?.companyName || meta?.leadCompanyName || meta?.clientName || meta?.organizationName || ''
}

/** One short sentence per feed row; the actor's name is already the row title. */
function describeActivity(row) {
  const st = String(row?.subjectType || '').toLowerCase()
  const action = String(row?.action || '').toLowerCase()
  const meta = parseMeta(row?.meta)
  const entity = entityLabel(row, meta) || 'record'
  const sub = companyLabel(row, meta)
  const say = (verb) => ({
    sub,
    line: (
      <>
        {verb} <span className="font-semibold text-ink">{entity}</span>
      </>
    ),
  })

  if (st === 'lead_company' && action === 'create') return say('Assigned a new lead')
  if (st === 'task' && /complet/i.test(row?.summary || '')) return say('Completed task')
  if (st === 'meeting') return say('Scheduled a meeting')
  if (st === 'proposal') return say('Created a proposal')
  if (st === 'invoice') return say('Updated invoice')
  if (action === 'comment') return say('Commented on')
  return { sub, line: row?.summary || 'Activity update' }
}

export default function TeamActivityFeedWidget({ className = '' }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const { data } = await fetchCrmActivityFeed({ limit: LIMIT, start: 0 })
        if (!cancelled) setItems(Array.isArray(data) ? data : [])
      } catch {
        if (!cancelled) setItems([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <DashboardInsightShell
      title="Team activity"
      subtitle="The latest changes by your team"
      viewAllHref="/activities"
      viewAllLabel="View all activities"
      className={className}
    >
      {loading ? (
        <ListSkeleton rows={5} />
      ) : items.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-2">No team activity yet.</p>
      ) : (
        <ul className="fudge-rows max-h-[28rem] divide-y divide-line overflow-y-auto" aria-label="Team activity">
          {items.map((row, i) => {
            const d = describeActivity(row)
            return (
              <li key={row.id ?? i} style={{ '--i': i }}>
                <PersonRow
                  initials={actorInitials(row.actor)}
                  name={actorName(row.actor)}
                  subtitle={[d.sub, formatWhen(row.createdAt)].filter(Boolean).join(' · ')}
                >
                  <p className="mt-0.5 line-clamp-2 text-xs text-ink-2">{d.line}</p>
                </PersonRow>
              </li>
            )
          })}
        </ul>
      )}
    </DashboardInsightShell>
  )
}
