'use client'

import { useEffect, useState } from 'react'
import { Card, CardSkeleton, ProgressBar, ReportLine, ReportLines, plural } from '@webfudge/ui'
import { CardLink } from '../shared'
import { api, appName, formatDate } from '../../lib/saas'

/** Readable names for AI feature keys; unknown keys fall back to the key itself. */
const FEATURE_LABEL = {
  'grow.lead_score': 'Lead scoring',
  'grow.followup_email': 'Follow-up emails',
  'work.task_summary': 'Task summaries',
  'voice.transcribe': 'Voice notes to text',
}
const count = (n) => n.toLocaleString('en-IN')

/**
 * Fudge Nexa credits for this month (P5): used / included, when they reset, and what used them.
 * Renders nothing when AI is switched off for this deployment.
 */
export default function AiCreditsCard({ orgId }) {
  const [usage, setUsage] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    setUsage(null)
    setError('')
    api('/api/ai/usage', { orgId })
      .then((res) => alive && setUsage(res.data))
      .catch((e) => alive && setError(e.message))
    return () => {
      alive = false
    }
  }, [orgId])

  if (error) return <Card title="AI credits"><p className="text-sm text-ink-2">{error}</p></Card>
  if (!usage) return <CardSkeleton lines={3} />
  if (usage.enabled === false) return null

  const used = usage.allowance ? Math.min(100, Math.round((usage.used / usage.allowance) * 100)) : 0
  const included = Object.entries(usage.byApp || {}).filter(([, a]) => a.credits > 0)

  return (
    <Card title="AI credits" subtitle={`What Fudge Nexa used this month. Starts again on ${formatDate(usage.resetsOn)}.`} actions={<CardLink href="/ai-approvals">AI approvals</CardLink>}>
      {usage.allowance === 0 ? (
        <p className="text-sm text-ink-2">Your plans do not include AI credits. Choose Pro or Business for an app to use Fudge Nexa.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[30px] font-semibold leading-none tracking-tight tabular-nums text-ink">{count(usage.remaining)}<span className="ml-2 text-sm font-normal tracking-normal text-ink-2">credits left</span></p>
            <p className="text-sm tabular-nums text-ink-2">{count(usage.used)} of {count(usage.allowance)} used</p>
          </div>
          <ProgressBar className="mt-4" label={false} value={used} tone={used >= 100 ? 'danger' : 'accent'} aria-label="AI credits used this month" />
          {usage.remaining === 0 ? <p className="mt-3 text-sm text-rose-ink">All credits are used, so Fudge Nexa waits until {formatDate(usage.resetsOn)}. A bigger plan gives you more.</p> : null}
          {included.length ? <p className="mt-3 text-xs text-ink-2">Every month you get {included.map(([app, a]) => `${count(a.credits)} with ${appName(app)}`).join(', ')}.</p> : null}
        </>
      )}
      {usage.byFeature?.length ? (
        <div className="mt-5 border-t border-line pt-4">
          <ReportLines>{usage.byFeature.map((f) => <ReportLine key={f.feature} label={FEATURE_LABEL[f.feature] || f.feature} hint={`Used ${plural(f.calls, 'time')}`} value={plural(f.credits, 'credit')} />)}</ReportLines>
        </div>
      ) : null}
    </Card>
  )
}
