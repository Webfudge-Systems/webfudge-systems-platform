'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Card, IS_SAAS_PLATFORM, PlanGate, usePlanFeature } from '@webfudge/ui'
import strapiClient from '../../lib/strapiClient'
import { LevelBadge } from '../ProjectRiskPanel'
import { LoadError, plural } from '../shared'

const MAX_ROWS = 6

/**
 * Portfolio: projects likely to finish late (W19 risk radar) and clients asking for work outside the
 * agreed scope. SaaS only, plan-gated. Hidden while there is nothing to act on.
 */
function RiskRadarCard() {
  const scopeAllowed = usePlanFeature('pm.scope_watch').allowed
  const [risk, setRisk] = useState(null)
  const [scope, setScope] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    setError('')
    strapiClient
      .get('/risk-radar/portfolio')
      .then((r) => setRisk(r?.data || null))
      .catch((e) => setError(e?.message || 'Could not load the forecast'))
    if (scopeAllowed) {
      strapiClient
        .get('/scope-watch/portfolio')
        .then((r) => setScope(r?.data || null))
        .catch(() => setScope(null))
    }
  }, [scopeAllowed])
  useEffect(() => {
    load()
  }, [load])

  if (error) return <LoadError message={error} onRetry={load} />
  if (!risk) return null
  const scopeById = new Map((scope?.projects || []).map((p) => [p.id, p]))
  const all = risk.projects.filter((p) => p.level !== 'low' || scopeById.has(p.id))
  if (!all.length) return null

  const s = risk.summary
  const orders = scope?.summary?.pendingChangeOrders
  const summary = [
    s.slipping ? `${plural(s.slipping, 'project')} likely to finish late` : null,
    s.reassignments ? `${plural(s.reassignments, 'task')} better with someone else` : null,
    orders ? `${plural(orders, 'change order')} to approve` : null,
  ].filter(Boolean)

  return (
    <Card className="overflow-hidden rounded-card !p-0 shadow-card" aria-labelledby="risk-radar-heading">
      <div className="border-b border-line px-4 py-4 sm:px-6">
        <h2 id="risk-radar-heading" className="text-base font-semibold text-ink">
          Risk radar
        </h2>
        <p className="mt-0.5 text-sm text-ink-2">{summary.length ? summary.join(' · ') : 'Projects to keep an eye on'}</p>
      </div>
      <ul className="divide-y divide-line">
        {all.slice(0, MAX_ROWS).map((p) => {
          const sc = scopeById.get(p.id)
          const top = p.topTasks[0]
          const why = [
            top ? `${top.name}: ${top.reason}` : p.reasons[0],
            sc?.outOfScope ? `${plural(sc.outOfScope, 'request')} outside the agreed scope` : null,
          ].filter(Boolean)
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-6">
              <div className="min-w-0 flex-1 basis-60">
                <Link href={`/projects/${p.slug || p.id}`} className="text-sm font-semibold text-ink hover:text-accent">
                  {p.name}
                </Link>
                {why.length ? <p className="mt-0.5 text-xs text-ink-2">{why.join(' · ')}</p> : null}
              </div>
              <span className={`text-sm ${p.slipDays ? 'font-medium text-rose-ink' : 'text-ink-2'}`}>
                {p.slipDays ? `${plural(p.slipDays, 'day')} late at this pace` : p.projectedFinish ? 'On pace' : 'No forecast yet'}
              </span>
              <span className="flex w-28">
                <LevelBadge level={p.level} />
              </span>
            </li>
          )
        })}
      </ul>
      {all.length > MAX_ROWS ? <p className="border-t border-line px-4 py-3 text-xs text-ink-2 sm:px-6">And {all.length - MAX_ROWS} more</p> : null}
    </Card>
  )
}

export default function RiskRadar() {
  if (!IS_SAAS_PLATFORM) return null
  return (
    <PlanGate feature="pm.risk_radar" compact>
      <RiskRadarCard />
    </PlanGate>
  )
}
