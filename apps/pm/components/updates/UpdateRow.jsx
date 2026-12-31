'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Badge, ListSkeleton, SegmentedControl } from '@webfudge/ui'
import strapiClient from '../../lib/strapiClient'
import { DisclosureRow, HealthBadge, LoadError } from '../shared'
import VersionEditor from './VersionEditor'
import { AUDIENCES, STATUS, statusOf, weekLabel } from './updateUi'

function Details({ report, channels, onChanged }) {
  const versions = AUDIENCES.filter((a) => report.versions?.[a.value])
  const [audience, setAudience] = useState(versions[0]?.value)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const changed = useRef(onChanged)
  changed.current = onChanged

  // The list does not say who may send; the single report does.
  const load = useCallback(async () => {
    try {
      const res = await strapiClient.get(`/status-reports/${report.id}`)
      changed.current(res.data)
      setError('')
      setReady(true)
    } catch (e) {
      setError(e?.message || 'Could not open this update')
    }
  }, [report.id])
  useEffect(() => {
    load()
  }, [load])

  if (!ready) return error ? <LoadError message={error} onRetry={load} /> : <ListSkeleton rows={3} avatar={false} />
  if (!versions.length) return <p className="text-sm text-ink-2">This update is empty.</p>
  return (
    <>
      {versions.length > 1 ? (
        <SegmentedControl
          className="mb-4"
          size="sm"
          aria-label="Version"
          pillClassName="bg-ink"
          value={audience}
          onChange={setAudience}
          options={versions.map((a) => ({ value: a.value, label: `${a.label} version` }))}
        />
      ) : null}
      {/* Both stay mounted so switching between them keeps unsaved edits. */}
      {versions.map((a) => (
        <div key={a.value} hidden={a.value !== audience}>
          <VersionEditor report={report} audience={a} channels={channels} onChanged={onChanged} onReload={load} />
        </div>
      ))}
    </>
  )
}

/** One project's week: where it stands, opening to the two messages. */
export default function UpdateRow({ report, channels, open, onToggle, onChanged }) {
  const status = STATUS[statusOf(report)] || STATUS.draft
  const a = report.activity
  const meta = [
    report.project?.client,
    weekLabel(report),
    a ? `${a.doneThisWeek} done` : null,
    a?.blockedOrOverdue ? `${a.blockedOrOverdue} blocked or overdue` : null,
  ].filter(Boolean)

  return (
    <DisclosureRow
      open={open}
      onToggle={onToggle}
      title={
        <span className="min-w-0">
          <span className="block break-words text-sm font-semibold text-ink">{report.project?.name || 'Project'}</span>
          <span className="mt-0.5 block text-xs text-ink-2">{meta.join(' · ')}</span>
        </span>
      }
      aside={
        <>
          {report.health ? <HealthBadge value={report.health} /> : null}
          <span className="flex w-24">
            <Badge size="sm" variant={status.variant} className="whitespace-nowrap">
              {status.label}
            </Badge>
          </span>
        </>
      }
    >
      <Details report={report} channels={channels} onChanged={onChanged} />
    </DisclosureRow>
  )
}
