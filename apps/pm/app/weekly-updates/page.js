'use client'

import { useCallback, useEffect, useState } from 'react'
import { Megaphone, Sparkles } from 'lucide-react'
import { Button, Card, EmptyState, IS_SAAS_PLATFORM, InlineNotice, PlanGate, SegmentedControl, Select, TableSkeleton } from '@webfudge/ui'
import PMPageHeader from '../../components/PMPageHeader'
import { LoadError, plural } from '../../components/shared'
import { ErrorNotice, toError } from '../../components/triage/shared'
import UpdateRow from '../../components/updates/UpdateRow'
import WriteUpdateModal from '../../components/updates/WriteUpdateModal'
import { needsReview, statusOf, weekLabel } from '../../components/updates/updateUi'
import strapiClient from '../../lib/strapiClient'

const FILTERS = [
  { value: 'review', label: 'To review', match: needsReview },
  { value: 'sent', label: 'Sent', match: (r) => statusOf(r) === 'sent' },
  { value: 'all', label: 'All', match: () => true },
]

/**
 * W17 Status Reporter (SaaS). Every Friday Fudge Nexa drafts a weekly update per active project from
 * real task activity: one message for the client, one for the team. Check, edit and send each one.
 */
function WeeklyUpdates() {
  const [reports, setReports] = useState(null)
  const [meta, setMeta] = useState({})
  const [show, setShow] = useState('review')
  const [week, setWeek] = useState('')
  const [openId, setOpenId] = useState(null)
  const [writing, setWriting] = useState(false)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const res = await strapiClient.get('/status-reports', { limit: 100 })
      setMeta(res?.meta || {})
      setReports(res?.data || [])
    } catch (e) {
      setError(toError(e))
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const changed = (next, kind, audience) => {
    if (!next) return
    setReports((rows) => rows.map((r) => (r.id === next.id ? next : r)))
    if (!kind) return
    const version = next.versions[audience.value]
    const name = next.project?.name || 'this project'
    if (kind === 'send' && version.delivered === false) setNotice({ tone: 'warning', text: version.deliveryNote || 'The email was not delivered.' })
    else if (kind === 'send') setNotice({ tone: 'success', text: `${name}: sent to ${audience.to}.` })
    else if (kind === 'save') setNotice({ tone: 'success', text: `${name}: draft saved.` })
    else setNotice({ tone: 'success', text: `${name}: draft for ${audience.to} discarded.` })
  }

  const written = (report) => {
    setReports((rows) => [report, ...rows.filter((r) => r.id !== report.id)])
    setWriting(false)
    setNotice(null)
    setShow('review')
    setWeek('')
    setOpenId(report.id)
  }

  if (!reports) {
    if (error?.message) return <LoadError message={error.message} onRetry={load} />
    return error ? <ErrorNotice error={error} /> : <TableSkeleton card rows={4} columns={3} label="Loading weekly updates" />
  }

  const weeks = [...new Map(reports.map((r) => [r.weekKey, r])).values()]
  const inWeek = reports.filter((r) => !week || r.weekKey === week)
  const filter = FILTERS.find((f) => f.value === show)
  // The open one stays while you work on it, even once it no longer matches the filter.
  const visible = inWeek.filter((r) => filter.match(r) || r.id === openId)
  const waiting = inWeek.filter(needsReview).length
  const changeFilter = (apply) => (value) => {
    apply(value)
    setOpenId(null)
  }
  const writeButton = (
    <Button rounded="pill" onClick={() => setWriting(true)}>
      <Sparkles className="mr-1.5 h-4 w-4" aria-hidden />
      Write an update
    </Button>
  )

  return (
    <>
      {reports.length ? (
        <Card className="rounded-card !p-3 shadow-card">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <SegmentedControl
              size="sm"
              aria-label="Show updates"
              value={show}
              onChange={changeFilter(setShow)}
              pillClassName="bg-ink"
              className="whitespace-nowrap"
              options={FILTERS.map((f) => ({ value: f.value, label: f.label, count: inWeek.filter(f.match).length }))}
            />
            <Select
              aria-label="Week"
              containerClassName="w-48"
              value={week}
              onChange={changeFilter(setWeek)}
              placeholder="All weeks"
              options={weeks.map((r) => ({ value: r.weekKey, label: r.weekKey === meta.weekKey ? `This week, ${weekLabel(r)}` : weekLabel(r) }))}
            />
            <div className="sm:ml-auto">{writeButton}</div>
          </div>
        </Card>
      ) : null}

      {notice ? <InlineNotice tone={notice.tone}>{notice.text}</InlineNotice> : null}

      <Card className="overflow-hidden rounded-card !p-0 shadow-card">
        {visible.length ? (
          <>
            <p className="border-b border-line px-4 py-3 text-sm text-ink-2 sm:px-6">
              {waiting ? (
                <>
                  <span className="font-semibold tabular-nums text-ink">{plural(waiting, 'update')}</span> to review. Nothing is sent until you send it.
                </>
              ) : (
                'Nothing left to review.'
              )}
            </p>
            <ul className="divide-y divide-line">
              {visible.map((r) => (
                <UpdateRow
                  key={r.id}
                  report={r}
                  channels={meta.channels || []}
                  open={openId === r.id}
                  onToggle={() => setOpenId((id) => (id === r.id ? null : r.id))}
                  onChanged={changed}
                />
              ))}
            </ul>
          </>
        ) : !reports.length ? (
          <EmptyState
            icon={Megaphone}
            title="No weekly updates yet"
            description="Nexa drafts one for every active project on Friday at 4 pm. You can also write one now."
            action={writeButton}
          />
        ) : (
          <EmptyState
            icon={Megaphone}
            title={show === 'sent' ? 'Nothing sent yet' : 'Nothing left to review'}
            description={show === 'sent' ? null : 'New drafts arrive on Friday at 4 pm.'}
          />
        )}
      </Card>

      {writing ? <WriteUpdateModal thisWeek={reports.filter((r) => r.weekKey === meta.weekKey)} onClose={() => setWriting(false)} onWritten={written} /> : null}
    </>
  )
}

export default function WeeklyUpdatesPage() {
  return (
    <div className="space-y-4 p-4 md:p-6">
      <PMPageHeader title="Weekly updates" subtitle="Nexa drafts each project's week. You check it and send it." showBack={false} hideBreadcrumb />
      {IS_SAAS_PLATFORM ? (
        <PlanGate feature="pm.ai_teammates">
          <WeeklyUpdates />
        </PlanGate>
      ) : (
        <Card className="rounded-card shadow-card">
          <EmptyState icon={Megaphone} title="Weekly updates are part of Fudge Nexa in the SaaS edition." />
        </Card>
      )}
    </div>
  )
}
