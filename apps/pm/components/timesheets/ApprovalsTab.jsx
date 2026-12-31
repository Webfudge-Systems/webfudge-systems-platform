'use client'

import { useCallback, useEffect, useState } from 'react'
import { ClipboardCheck } from 'lucide-react'
import { Avatar, Badge, Button, Card, EmptyState, InlineNotice, Modal, SegmentedControl, Table, TableSkeleton, Textarea } from '@webfudge/ui'
import { weekRange } from '../capacity/capacityUtils'
import timesheetService from '../../lib/api/timesheetService'
import TimeGrid, { WeekSummary } from './TimeGrid'
import { STATUS, buildRows, fmtH } from './timesheetUtils'

/** The whole week, day by day, before deciding on it. */
function ReviewModal({ sheet, onClose, onDecide }) {
  const [week, setWeek] = useState(null)
  const [error, setError] = useState('')
  const [sendingBack, setSendingBack] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState('')

  useEffect(() => {
    timesheetService
      .getWeek(sheet.weekStart, sheet.user?.id)
      .then(setWeek)
      .catch((e) => setError(e?.message || 'Could not load this week'))
  }, [sheet])

  const decide = async (kind) => {
    setBusy(kind)
    setError('')
    try {
      await onDecide(sheet, kind, note.trim())
    } catch (e) {
      setError(e?.message || 'Could not save')
      setBusy('')
    }
  }

  const rows = week ? buildRows([], week.entries) : []
  return (
    <Modal isOpen onClose={onClose} size="xl" title={sheet.user?.name || 'Timesheet'} description={weekRange(sheet.weekStart)}>
      <div className="space-y-4">
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        {week ? (
          <div className="-mx-[26px] -mt-5">
            <WeekSummary rows={rows} />
            <TimeGrid rows={rows} days={week.days} />
          </div>
        ) : error ? null : (
          <TableSkeleton rows={3} columns={7} label="Loading week" />
        )}
        {sheet.decisionNote ? <Modal.Callout tone="warning">Sent back: {sheet.decisionNote}</Modal.Callout> : null}
        {sendingBack ? (
          <Textarea
            label="What needs fixing?"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            autoFocus
            aria-label="What needs fixing?"
          />
        ) : null}
        {sheet.status === 'submitted' ? (
          <Modal.Footer>
            {sendingBack ? (
              <>
                <Button variant="outline" rounded="pill" onClick={() => setSendingBack(false)}>
                  Cancel
                </Button>
                <Button rounded="pill" disabled={!note.trim()} loading={busy === 'reject'} onClick={() => decide('reject')}>
                  Send back
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" rounded="pill" onClick={() => setSendingBack(true)}>
                  Send back
                </Button>
                <Button rounded="pill" loading={busy === 'approve'} onClick={() => decide('approve')}>
                  Approve {fmtH(sheet.totalHours)}
                </Button>
              </>
            )}
          </Modal.Footer>
        ) : null}
      </div>
    </Modal>
  )
}

export default function ApprovalsTab({ onChanged }) {
  const [status, setStatus] = useState('submitted')
  const [sheets, setSheets] = useState(null)
  const [open, setOpen] = useState(null)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  // One list for every filter, so the counts are always right.
  const load = useCallback(async () => {
    setError('')
    try {
      const all = await timesheetService.approvals('all')
      setSheets(all)
      onChanged?.(all.filter((s) => s.status === 'submitted').length)
    } catch (e) {
      setError(e?.message || 'Could not load timesheets')
    }
  }, [onChanged])

  useEffect(() => {
    load()
  }, [load])

  const decide = async (sheet, kind, note) => {
    if (kind === 'approve') await timesheetService.approve(sheet.id)
    else await timesheetService.reject(sheet.id, note)
    setDone(kind === 'approve' ? `Approved ${sheet.user?.name}'s week.` : `Sent back to ${sheet.user?.name}.`)
    setOpen(null)
    await load()
  }

  const count = (s) => (sheets || []).filter((x) => x.status === s).length
  const visible = (sheets || []).filter((s) => status === 'all' || s.status === status)

  const columns = [
    {
      key: 'user',
      label: 'Person',
      render: (_v, s) => (
        <div className="flex min-w-0 items-center gap-3">
          <Avatar alt={s.user?.name || 'Unknown'} />
          <span className="truncate text-sm font-semibold text-ink">{s.user?.name || 'Unknown'}</span>
        </div>
      ),
    },
    { key: 'weekStart', label: 'Week', render: (v) => <span className="whitespace-nowrap tabular-nums text-ink-2">{weekRange(v)}</span> },
    { key: 'totalHours', label: 'Hours', render: (v) => <span className="font-semibold tabular-nums text-ink">{fmtH(v)}</span> },
    { key: 'billableHours', label: 'Billable', render: (v) => <span className="tabular-nums text-ink-2">{fmtH(v)}</span> },
    { key: 'status', label: 'Status', render: (v) => <Badge variant={STATUS[v]?.variant}>{STATUS[v]?.label || v}</Badge> },
    {
      key: 'open',
      label: '',
      className: 'text-right',
      render: (_v, s) => (
        <Button
          size="sm"
          rounded="pill"
          variant={s.status === 'submitted' ? 'outline' : 'ghost'}
          aria-label={`${s.status === 'submitted' ? 'Review' : 'View'} ${s.user?.name}, ${weekRange(s.weekStart)}`}
          onClick={(e) => {
            e.stopPropagation()
            setDone('')
            setOpen(s)
          }}
        >
          {s.status === 'submitted' ? 'Review' : 'View'}
        </Button>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <Card className="rounded-card !p-3 shadow-card">
        <div className="max-w-full overflow-x-auto">
          <SegmentedControl
            size="sm"
            aria-label="Timesheet status"
            value={status}
            onChange={setStatus}
            pillClassName="bg-ink"
            className="whitespace-nowrap"
            options={[
              { value: 'submitted', label: 'Waiting', count: count('submitted') },
              { value: 'approved', label: 'Approved', count: count('approved') },
              { value: 'rejected', label: 'Sent back', count: count('rejected') },
              { value: 'all', label: 'All', count: sheets?.length || 0 },
            ]}
          />
        </div>
      </Card>
      {error ? (
        <InlineNotice tone="error">
          <span className="flex flex-wrap items-center justify-between gap-2">
            {error}
            <Button size="sm" variant="ghost" onClick={load}>
              Try again
            </Button>
          </span>
        </InlineNotice>
      ) : null}
      {done ? <InlineNotice tone="success">{done}</InlineNotice> : null}
      {!sheets ? (
        error ? null : (
          <TableSkeleton card rows={4} columns={5} label="Loading timesheets" />
        )
      ) : (
        <Card className="overflow-hidden rounded-card !p-0 shadow-card">
          {visible.length ? (
            <Table
              variant="modernEmbedded"
              keyField="id"
              columns={columns}
              data={visible}
              onRowClick={(s) => {
                setDone('')
                setOpen(s)
              }}
            />
          ) : (
            <EmptyState
              icon={ClipboardCheck}
              title={status === 'submitted' ? 'Nothing waiting for you' : 'No timesheets here'}
              description={status === 'submitted' ? 'Weeks show up here when your team submits them.' : null}
            />
          )}
        </Card>
      )}
      {open ? <ReviewModal sheet={open} onClose={() => setOpen(null)} onDecide={decide} /> : null}
    </div>
  )
}
