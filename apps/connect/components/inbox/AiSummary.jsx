'use client'

import { useEffect, useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { aiFeaturesApi } from '../../lib/aiFeaturesApi'
import { SentimentBadge } from './bits'

/** C15: one-click AI summary of the thread (stored on the conversation) and an on-demand AI mood check. Read-only: sends nothing. */
export default function AiSummary({ conv }) {
  const [sum, setSum] = useState(null)
  const [sent, setSent] = useState(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => {
    let live = true
    setSum(null); setSent(null); setErr('')
    aiFeaturesApi.getSummary(conv.id).then((d) => live && setSum(d)).catch(() => {})
    aiFeaturesApi.getSentiment(conv.id).then((d) => live && setSent(d)).catch(() => {})
    return () => { live = false }
  }, [conv.id])
  const run = (key, fn, set) => async () => {
    setBusy(key); setErr('')
    try { set(await fn(conv.id)) } catch (e) { setErr(e?.message || 'AI is not available right now.') } finally { setBusy('') }
  }
  const shown = sent || conv.sentiment
  return (
    <section aria-label="AI summary" data-testid="ai-summary">
      <h3 className="mb-1.5 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-gray-400">
        <span className="flex items-center gap-1"><Sparkles className="h-3 w-3" aria-hidden="true" />AI summary</span>
        <SentimentBadge s={shown} />
      </h3>
      {sum ? (
        <div className="space-y-1.5 text-sm">
          <p className="whitespace-pre-wrap">{sum.summary}</p>
          {sum.keyPoints?.length ? <ul className="list-disc space-y-0.5 pl-4 text-xs text-gray-600 dark:text-neutral-400">{sum.keyPoints.map((k, i) => <li key={i}>{k}</li>)}</ul> : null}
          {sum.nextStep ? <p className="text-xs"><span className="font-medium">Next:</span> {sum.nextStep}</p> : null}
          <p className="text-[11px] text-gray-400">{sum.source === 'ai' ? 'AI' : 'Basic'} summary · {new Date(sum.at).toLocaleString()}{sum.trigger === 'resolved' ? ' · on resolve' : ''}</p>
        </div>
      ) : <p className="text-sm text-gray-500">No summary yet.</p>}
      {shown?.reasons?.length ? <p className="mt-1 text-[11px] text-gray-500">Signals: {shown.reasons.join(', ')}</p> : null}
      {err ? <p role="alert" className="mt-1.5 text-xs text-red-600">{err}</p> : null}
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button onClick={run('sum', aiFeaturesApi.makeSummary, setSum)} disabled={Boolean(busy)} className="flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-50">
          {busy === 'sum' ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : null}{sum ? 'Refresh summary' : 'Summarize'}
        </button>
        <button onClick={run('sent', aiFeaturesApi.analyzeSentiment, setSent)} disabled={Boolean(busy)} className="rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-medium hover:bg-gray-50 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800">
          {busy === 'sent' ? 'Checking…' : 'Check mood with AI'}
        </button>
      </div>
    </section>
  )
}
