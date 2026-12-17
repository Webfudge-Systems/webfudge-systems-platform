'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { Card } from '@webfudge/ui'
import leadCompanyService from '../../lib/api/leadCompanyService'
import { currentStrapiUserId } from '../../lib/rbac'
import { InitialsAvatar } from '../KanbanParts'

const DAYS_AHEAD = 7
const CLOSED_STATUSES = ['LOST', 'CONVERTED']

function startOfToday() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

function dueLabel(dateStr) {
  if (!dateStr) return ''
  const due = new Date(`${String(dateStr).slice(0, 10)}T00:00:00`)
  const days = Math.round((due - startOfToday()) / 86400000)
  if (days < 0) return `${Math.abs(days)} day${days === -1 ? '' : 's'} overdue`
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  return due.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

/** Leads assigned to me whose next-connect date is overdue or within the next week. */
export default function FollowUpsDueWidget({ className = '' }) {
  const [leads, setLeads] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const uid = currentStrapiUserId()
      if (!uid) {
        setLoading(false)
        return
      }
      const until = startOfToday()
      until.setDate(until.getDate() + DAYS_AHEAD)
      try {
        const res = await leadCompanyService.getAll({
          sort: 'nextConnectDate:asc',
 'pagination[pageSize]': 20,
          filters: {
            assignedTo: { id: { $eq: uid } },
            nextConnectDate: { $notNull: true, $lte: until.toISOString().slice(0, 10) },
            status: { $notIn: CLOSED_STATUSES },
          },
        })
        if (!cancelled) setLeads(Array.isArray(res?.data) ? res.data : [])
      } catch (e) {
        if (!cancelled) setError(e?.message || 'Could not load follow-ups')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <Card className={`flex flex-col p-6 shadow-card ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-ink">Follow-ups due</h2>
          <p className="mt-0.5 text-sm text-ink-2">Your leads to connect with in the next {DAYS_AHEAD} days</p>
        </div>
        <Link
          href="/sales/lead-companies"
          aria-label="All leads"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-white text-ink transition-colors hover:border-ink hover:bg-ink hover:text-white"
        >
          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />
        </Link>
      </div>

      {loading ? (
        <p className="py-6 text-sm text-ink-2">Loading follow-ups…</p>
      ) : error ? (
        <p className="py-6 text-sm text-rose-ink">{error}</p>
      ) : leads.length === 0 ? (
        <p className="py-6 text-sm text-ink-2">No follow-ups due. You&apos;re all caught up.</p>
      ) : (
        <ul className="divide-y divide-line">
          {leads.map((lead) => {
            const label = dueLabel(lead.nextConnectDate)
            const overdue = label.includes('overdue')
            return (
              <li key={lead.id}>
                <Link
                  href={`/sales/lead-companies/${lead.id}`}
                  className="flex items-center gap-3 py-3 hover:bg-canvas"
                >
                  <InitialsAvatar name={lead.companyName || 'Lead'} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{lead.companyName || 'Lead'}</p>
                    <p className="truncate text-xs capitalize text-ink-3">{String(lead.status || '').replace(/_/g, ' ')}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      overdue ? 'bg-rose-soft text-rose-ink' : 'bg-sage text-sage-ink'
                    }`}
                  >
                    {label}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

    </Card>
  )
}
