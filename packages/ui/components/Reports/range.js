'use client'

import { useMemo, useState } from 'react'
import { billingDate, billingToday, daysBetween, plusDays } from '../Billing/billing'

/** The periods every report page offers. "Maximum" starts at the first record there is. */
export const REPORT_PRESETS = [
  { value: '30', label: 'Last 30 days' },
  { value: '60', label: 'Last 60 days' },
  { value: '90', label: 'Last 90 days' },
  { value: '12m', label: 'Last 12 months' },
  { value: 'max', label: 'Maximum' },
  { value: 'custom', label: 'Choose dates' },
]

const monthStart = (day) => `${day.slice(0, 7)}-01`
/** Same day `n` months away, kept inside that month (31 March back one month is 28 February). */
export function plusMonths(day, n) {
  const [y, m, d] = day.split('-').map(Number)
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10)
}
const monthsIn = (from, to) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) + 1
const named = (day, options) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', options)
const DAY = { day: 'numeric', month: 'short' }

/** How finely a period is drawn: days up to a month, weeks up to half a year, then months. */
export const stepOf = (from, to) => {
  const days = daysBetween(from, to) + 1
  return days <= 31 ? 'day' : days <= 183 ? 'week' : 'month'
}

/** The period as equal steps, oldest first: [{ from, to, label, long }]. Steps never reach outside the period. */
export function reportSteps(from, to, step = stepOf(from, to)) {
  if (!from || !to || from > to) return []
  const out = []
  for (let at = from; at <= to; ) {
    const next = step === 'day' ? plusDays(at, 1) : step === 'week' ? plusDays(at, 7) : plusMonths(monthStart(at), 1)
    const end = plusDays(next, -1) > to ? to : plusDays(next, -1)
    const month = step === 'month'
    out.push({
      from: at,
      to: end,
      label: named(at, month ? (at.slice(5, 7) === '01' ? { month: 'short', year: '2-digit' } : { month: 'short' }) : DAY),
      long: month ? named(at, { month: 'long', year: 'numeric' }) : at === end ? named(at, { weekday: 'short', ...DAY }) : `${named(at, DAY)} to ${named(end, DAY)}`,
    })
    at = next
  }
  return out
}

/** The matching period just before, or null when there is nothing to compare with. */
export function periodBefore(from, to) {
  if (!from || !to || from > to) return null
  // Long periods compare month with month, so February lines up with February.
  if (stepOf(from, to) === 'month') {
    const n = monthsIn(from, to)
    return { from: plusMonths(from, -n), to: plusMonths(to, -n) }
  }
  const days = daysBetween(from, to) + 1
  return { from: plusDays(from, -days), to: plusDays(from, -1) }
}

export const periodText = (from, to) => (from && to ? `${billingDate(from)} to ${billingDate(to)}` : '')

/**
 * The chosen period of a report page. `first` is the day of the oldest record, which "Maximum" starts from:
 * '' until it is known, and any word such as 'none' when there are no records yet.
 * @returns {{ preset, from, to, before, text, set, max: boolean }}
 */
export function useReportRange({ first = '', preset: start = '30' } = {}) {
  const today = billingToday()
  const [pick, setPick] = useState({ preset: start, from: '', to: '' })
  return useMemo(() => {
    const { preset } = pick
    const max = preset === 'max'
    let [from, to] = [plusDays(today, 1 - Number(preset)), today]
    if (preset === '12m') from = plusMonths(monthStart(today), -11)
    if (max) from = first ? (first < today ? first : today) : ''
    if (preset === 'custom') [from, to] = [pick.from, pick.to]
    return {
      preset, from, to, max,
      before: max ? null : periodBefore(from, to),
      text: periodText(from, to),
      // Choosing dates starts from the period on screen, so nothing jumps.
      set: (patch) => setPick((p) => ({ ...p, ...(patch.preset === 'custom' ? { from: from || today, to } : {}), ...patch })),
    }
  }, [pick, first, today])
}

/** Adds up a { 'YYYY-MM-DD': number } map from one day to another. */
export const sumDays = (daily, period) =>
  period ? Object.entries(daily || {}).reduce((n, [day, v]) => (day >= period.from && day <= period.to ? n + Number(v || 0) : n), 0) : 0

/** Rows turned into a { 'YYYY-MM-DD': number } map. */
export function perDay(list, dateOf, pick = () => 1) {
  const out = {}
  for (const x of list) {
    const day = String(dateOf(x) || '').slice(0, 10)
    if (day) out[day] = (out[day] || 0) + (Number(pick(x)) || 0)
  }
  return out
}

/** Points for `TrendChart`: each step of the period, with the same step of the period before as `prev`. */
export function trendPoints(daily, range) {
  const steps = reportSteps(range.from, range.to)
  const old = range.before ? reportSteps(range.before.from, range.before.to, stepOf(range.from, range.to)) : []
  return steps.map((s, i) => ({ ...s, value: sumDays(daily, s), prev: old[i] ? sumDays(daily, old[i]) : null }))
}

/**
 * The change pill of a KPI card: { change, changeType }, or {} when nothing changed or there is nothing to compare with.
 * `points` compares two percentages by difference; `lowIsGood` turns the colours round.
 */
export function changeOf(now, was, { points = false, lowIsGood = false } = {}) {
  if (now == null || was == null || (!points && !was)) return {}
  const by = Math.round(points ? now - was : ((now - was) / Math.abs(was)) * 100)
  if (!by) return {}
  return { change: `${by > 0 ? '+' : '−'}${Math.abs(by)}${points ? ' pts' : '%'}`, changeType: by > 0 !== lowIsGood ? 'increase' : 'decrease', changeLabel: 'vs previous period' }
}
