'use client'

import { Megaphone } from 'lucide-react'
import { adTitle } from '../../lib/ctwa'

/** The Click-to-WhatsApp ad that started this chat (C17). Renders nothing for organic chats. compact = one line for the thread header. */
export default function AdSource({ ctwa, compact = false }) {
  if (!ctwa) return null
  const title = adTitle(ctwa)
  if (compact) {
    return (
      <p data-testid="ad-source-bar" className="flex items-center gap-1.5 border-b border-orange-100 bg-orange-50 px-4 py-1.5 text-xs text-orange-900 dark:border-orange-900/40 dark:bg-orange-950/30 dark:text-orange-200">
        <Megaphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">Came from a Click-to-WhatsApp ad: <strong className="font-medium">{title}</strong>{ctwa.headline && ctwa.headline !== title ? ` · “${ctwa.headline}”` : ''}</span>
      </p>
    )
  }
  const rows = [['Campaign', ctwa.campaignName], ['Ad', ctwa.adName], ['Ad ID', ctwa.adId], ['Headline', ctwa.headline]].filter(([, v]) => v)
  return (
    <section data-testid="ad-source" aria-label="Ad source">
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400">Ad source</h3>
      <div className="space-y-1 rounded-lg border border-gray-200 px-2.5 py-2 text-sm dark:border-neutral-800">
        {rows.map(([k, v]) => <p key={k} className="flex justify-between gap-3"><span className="text-gray-500">{k}</span><span className="min-w-0 truncate text-right">{v}</span></p>)}
        {ctwa.sourceUrl ? <p className="truncate pt-0.5 text-xs"><a href={ctwa.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-orange-700 underline dark:text-orange-300">Open the ad</a></p> : null}
        {ctwa.latest ? <p className="pt-0.5 text-xs text-gray-500">Later also clicked: {adTitle(ctwa.latest)}</p> : null}
      </div>
    </section>
  )
}
