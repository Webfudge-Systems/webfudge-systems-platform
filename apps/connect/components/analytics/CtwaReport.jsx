'use client'

import { useEffect, useState } from 'react'
import { ctwaApi } from '../../lib/api'
import { adTitle, isEmptyReport, money } from '../../lib/ctwa'

const th = 'pb-2 text-right font-medium'

/** Click-to-WhatsApp ads (C17): chats, leads, sales and cost per ad for the selected date range. */
export default function CtwaReport({ range }) {
  const [state, setState] = useState({ loading: true, error: null, report: null })
  useEffect(() => {
    if (!range?.from || !range?.to || range.from > range.to) return undefined
    let live = true
    setState((s) => ({ ...s, loading: true, error: null }))
    ctwaApi.report({ from: range.from, to: range.to })
      .then((r) => live && setState({ loading: false, error: null, report: r.data }))
      .catch((e) => live && setState({ loading: false, error: e.message || 'Could not load the ads report', report: null }))
    return () => { live = false }
  }, [range?.from, range?.to])
  const { loading, error, report } = state
  return (
    <section className="mt-4 overflow-x-auto rounded-xl border border-gray-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900" data-testid="ctwa-report" aria-label="Click-to-WhatsApp ads">
      <h2 className="mb-1 text-sm font-semibold text-gray-900 dark:text-neutral-100">Click-to-WhatsApp ads</h2>
      <p className="mb-3 text-xs text-gray-500 dark:text-neutral-400">Chats started from an ad, the leads and sales they produced, and cost per lead / sale from the ad spend you added in Grow.</p>
      {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : loading && !report ? <p className="text-sm text-gray-500">Loading…</p> : isEmptyReport(report) ? (
        <p className="text-sm text-gray-500 dark:text-neutral-400" data-testid="ctwa-empty">No chats from Click-to-WhatsApp ads in this range yet.</p>
      ) : (
        <table className="w-full min-w-[640px] text-sm">
          <thead><tr className="text-left text-xs text-gray-500 dark:text-neutral-400"><th className="pb-2 font-medium">Ad</th><th className={th}>Chats</th><th className={th}>Leads</th><th className={th}>Sales</th><th className={th}>Revenue</th><th className={th}>Spend</th><th className={th}>Cost / lead</th><th className={th}>Cost / sale</th></tr></thead>
          <tbody>
            {report.ads.map((a) => (
              <tr key={a.adId || 'unknown'} className="border-t border-gray-100 dark:border-neutral-800">
                <td className="max-w-[240px] truncate py-2 text-gray-900 dark:text-neutral-100" title={a.adId}>{adTitle(a)}</td>
                <td className="py-2 text-right tabular-nums">{a.conversations}</td><td className="py-2 text-right tabular-nums">{a.leads}</td><td className="py-2 text-right tabular-nums">{a.sales}</td>
                <td className="py-2 text-right tabular-nums">{money(a.revenue)}</td><td className="py-2 text-right tabular-nums">{a.spend ? money(a.spend) : '–'}</td>
                <td className="py-2 text-right tabular-nums">{money(a.costPerLead)}</td><td className="py-2 text-right tabular-nums">{money(a.costPerSale)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="border-t border-gray-200 font-medium dark:border-neutral-700"><td className="pt-2">Total</td><td className="pt-2 text-right tabular-nums">{report.totals.conversations}</td><td className="pt-2 text-right tabular-nums">{report.totals.leads}</td><td className="pt-2 text-right tabular-nums">{report.totals.sales}</td><td className="pt-2 text-right tabular-nums">{money(report.totals.revenue)}</td><td className="pt-2 text-right tabular-nums">{report.totals.spend ? money(report.totals.spend) : '–'}</td><td className="pt-2 text-right tabular-nums">{money(report.totals.costPerLead)}</td><td className="pt-2 text-right tabular-nums">{money(report.totals.costPerSale)}</td></tr></tfoot>
        </table>
      )}
    </section>
  )
}
