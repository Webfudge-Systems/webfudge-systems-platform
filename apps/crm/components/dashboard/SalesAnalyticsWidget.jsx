'use client'

import { useState, useEffect, useMemo } from 'react'
import { Card, KPICard, HatchedBarChart, PinnedLineChart } from '@webfudge/ui'
import { formatCurrency } from '@webfudge/utils'
import dealService from '../../lib/api/dealService'
import { DEAL_STAGE_OPTIONS } from '../../lib/dealFormOptions'
import { ArrowUpRight } from 'lucide-react'

const MONTHS_BACK = 6

function normStage(stage) {
  const s = (stage == null ? 'discovery' : String(stage)).trim().toLowerCase()
  if (s === 'closed_won') return 'won'
  if (s === 'closed_lost') return 'lost'
  return s
}

function isWon(stage) {
  const s = normStage(stage)
  return s === 'won'
}

function isLost(stage) {
  const s = normStage(stage)
  return s === 'lost'
}

function dealMoney(d) {
  const n = Number(d?.value)
  return Number.isFinite(n) ? n : 0
}

function pctChangeRounded(prev, curr) {
  if (prev <= 0) return curr <= 0 ? 0 : 100
  return Math.round(((curr - prev) / prev) * 100)
}

function monthLabel(d) {
  return d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
}

/** Won revenue attributed to calendar month of `updatedAt` (best available without a won-at field). */
function wonRevenueInMonth(deals, year, monthIndex) {
  const start = new Date(year, monthIndex, 1, 0, 0, 0, 0)
  const end = new Date(year, monthIndex + 1, 0, 23, 59, 59, 999)
  return deals.reduce((sum, d) => {
    if (!isWon(d.stage)) return sum
    const t = new Date(d.updatedAt).getTime()
    if (Number.isNaN(t) || t < start.getTime() || t > end.getTime()) return sum
    return sum + dealMoney(d)
  }, 0)
}

export default function SalesAnalyticsWidget({ className = '' }) {
  const [loading, setLoading] = useState(true)
  const [deals, setDeals] = useState([])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        setLoading(true)
        const list = await dealService.fetchAll()
        if (!cancelled) setDeals(Array.isArray(list) ? list : [])
      } catch (e) {
        console.error('SalesAnalyticsWidget:', e)
        if (!cancelled) setDeals([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const computed = useMemo(() => {
    const totalDeals = deals.length
    const wonDealsCount = deals.filter((d) => isWon(d.stage)).length
    const lostDealsCount = deals.filter((d) => isLost(d.stage)).length
    const wonRevenue = deals.filter((d) => isWon(d.stage)).reduce((s, d) => s + dealMoney(d), 0)

    const conversionRate = totalDeals > 0 ? (wonDealsCount / totalDeals) * 100 : 0
    const closed = wonDealsCount + lostDealsCount
    const winRate = closed > 0 ? (wonDealsCount / closed) * 100 : 0

    const now = new Date()
    const rollingStart = new Date(now)
    rollingStart.setDate(rollingStart.getDate() - 30)
    rollingStart.setHours(0, 0, 0, 0)
    const wonLast30Days = deals
      .filter((d) => isWon(d.stage))
      .reduce((sum, d) => {
        const t = new Date(d.updatedAt).getTime()
        if (Number.isNaN(t) || t < rollingStart.getTime()) return sum
        return sum + dealMoney(d)
      }, 0)
    const salesVelocity = wonLast30Days / 30

    const prevAnchor = new Date(now.getFullYear(), now.getMonth() - 1, 15)
    const revenueThisMonth = wonRevenueInMonth(deals, now.getFullYear(), now.getMonth())
    const revenuePrevMonth = wonRevenueInMonth(deals, prevAnchor.getFullYear(), prevAnchor.getMonth())
    const revenueMoMPercent = pctChangeRounded(revenuePrevMonth, revenueThisMonth)

    const knownStages = new Set(DEAL_STAGE_OPTIONS.map((o) => o.value))
    const stageBars = DEAL_STAGE_OPTIONS.map(({ value, label }) => ({
      key: value,
      name: label,
      count: deals.filter((d) => {
        let k = normStage(d.stage)
        if (!knownStages.has(k)) k = 'discovery'
        return k === value
      }).length,
    }))

    const revenueTrend = []
    for (let i = MONTHS_BACK - 1; i >= 0; i--) {
      const ref = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const y = ref.getFullYear()
      const m = ref.getMonth()
      const label = monthLabel(ref)
      const revenue = wonRevenueInMonth(deals, y, m)
      revenueTrend.push({ label, revenue })
    }

    return {
      totalDeals,
      conversionRate,
      winRate,
      wonRevenue,
      trends: {
        revenue: { value: wonRevenue, change: revenueMoMPercent },
      },
      salesVelocity,
      revenueMoMPercent,
      stageBars,
      revenueTrend,
    }
  }, [deals])

  if (loading) {
    return (
      <Card className={`p-6 shadow-card ${className}`}>
        <div className="animate-pulse space-y-4">
          <div className="h-6 bg-canvas-2 rounded w-1/3" />
          <div className="grid grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 rounded-lg bg-accent-soft opacity-90"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
            <div className="h-56 bg-canvas rounded-lg" />
            <div className="h-56 bg-canvas rounded-lg" />
          </div>
        </div>
      </Card>
    )
  }

  const hasRevenueTrend = computed.revenueTrend.some((r) => r.revenue > 0)
  const hasStageData = computed.totalDeals > 0
  const compactMoney = (v) => formatCurrency(Number(v), { notation: 'compact', maximumFractionDigits: v >= 100000 ? 0 : 1 })
  const mom = computed.revenueMoMPercent

  return (
    <Card className={`p-6 shadow-card ${className}`}>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-ink">Sales Analytics</h2>
          <p className="text-sm text-ink-2">Performance insights and trends</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <KPICard
          className="!bg-canvas !shadow-none"
          title="Revenue"
          value={formatCurrency(computed.wonRevenue, { notation: 'compact' })}
          change={mom === 0 ? '0' : `${mom > 0 ? '+' : ''}${mom}%`}
          changeType={mom >= 0 ? 'increase' : 'decrease'}
          changeLabel="vs last month"
          trend={hasRevenueTrend ? computed.revenueTrend.map((r) => r.revenue) : undefined}
        />
        <KPICard
          className="!bg-canvas !shadow-none"
          title="Conversion"
          value={`${computed.conversionRate.toFixed(1)}%`}
          subtitle={`${computed.winRate.toFixed(1)}% win rate`}
          progress={computed.conversionRate / 100}
        />
        <KPICard
          className="!bg-canvas !shadow-none"
          title="Velocity"
          value={formatCurrency(computed.salesVelocity, { notation: 'compact' })}
          subtitle="Per day, last 30 days won"
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-card bg-canvas p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-ink">Revenue Trend</h3>
              <p className="mt-0.5 text-xs text-ink-3">Won deal value by calendar month</p>
            </div>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-white text-ink" aria-hidden>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.8} />
            </span>
          </div>
          {hasRevenueTrend ? (
            <PinnedLineChart
              data={computed.revenueTrend.map((r) => ({ label: r.label, value: r.revenue }))}
              formatValue={compactMoney}
            />
          ) : (
            <div className="flex h-56 items-center justify-center rounded-ctl bg-white px-4 text-center text-sm text-ink-3">
              No won revenue in the last six months. Chart updates when deals are marked won.
            </div>
          )}
        </div>

        <div className="rounded-card bg-canvas p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-ink">Deals by Stage</h3>
              <p className="mt-0.5 text-xs text-ink-3">Current pipeline distribution</p>
            </div>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-white text-ink" aria-hidden>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.8} />
            </span>
          </div>
          {hasStageData ? (
            <HatchedBarChart
              data={computed.stageBars.map((s) => ({ name: s.name, value: s.count }))}
              formatValue={(v) => `${Math.round(v)}`}
            />
          ) : (
            <div className="flex h-56 items-center justify-center rounded-ctl bg-white px-4 text-center text-sm text-ink-3">
              No deals yet. Create deals to see stage distribution.
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}
