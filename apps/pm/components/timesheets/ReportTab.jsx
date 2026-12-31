'use client'

import { useCallback, useEffect, useState } from 'react'
import { ClipboardList, Download } from 'lucide-react'
import { Button, Card, EmptyState, InlineNotice, Input, SegmentedControl, Select, Table, TableSkeleton } from '@webfudge/ui'
import LoadBar from '../capacity/LoadBar'
import { addDays, mondayOf, ymd } from '../capacity/capacityUtils'
import timesheetService, { downloadCsv } from '../../lib/api/timesheetService'
import { LOGGED } from './TimeGrid'
import { fmtH } from './timesheetUtils'

const LABEL = { client: 'Client', project: 'Project', person: 'Person' }

function periodRange(period) {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  if (period === 'this-week') return { from: mondayOf(), to: addDays(mondayOf(), 6) }
  if (period === 'last-week') return { from: addDays(mondayOf(), -7), to: addDays(mondayOf(), -1) }
  if (period === 'last-month') return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) }
  return { from: ymd(new Date(y, m, 1)), to: ymd(new Date(y, m + 1, 0)) }
}

export default function ReportTab({ isApprover }) {
  const [period, setPeriod] = useState('this-month')
  const [range, setRange] = useState(() => periodRange('this-month'))
  const [groupBy, setGroupBy] = useState('client')
  const [status, setStatus] = useState('approved')
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const { from, to } = range

  const load = useCallback(() => {
    if (!from || !to) return undefined
    let stale = false
    setError('')
    timesheetService
      .report({ from, to, groupBy, status })
      .then((r) => !stale && setReport(r.data))
      .catch((e) => {
        if (stale) return
        setReport(null)
        setError(e?.message || 'Could not load the report')
      })
    return () => {
      stale = true
    }
  }, [from, to, groupBy, status])

  useEffect(() => load(), [load])

  const exportEntries = async () => {
    setExporting(true)
    setError('')
    try {
      const rows = await timesheetService.entries({ from, to, status })
      downloadCsv(`time-entries_${from}_to_${to}.csv`, rows, [
        { label: 'Date', key: 'date' },
        { label: 'Person', get: (r) => r.user?.name },
        { label: 'Client', get: (r) => r.client?.name },
        { label: 'Project', get: (r) => r.project?.name },
        { label: 'Task', get: (r) => r.task?.name },
        { label: 'Hours', key: 'hours' },
        { label: 'Billable', get: (r) => (r.billable ? 'Yes' : 'No') },
        { label: 'Status', key: 'status' },
        { label: 'Note', key: 'note' },
      ])
    } catch (e) {
      setError(e?.message || 'Could not export')
    } finally {
      setExporting(false)
    }
  }

  const totals = report?.totals
  const pct = totals?.hours ? Math.round((totals.billableHours / totals.hours) * 100) : 0
  const num = (v) => <span className="tabular-nums">{fmtH(v)}</span>

  return (
    <div className="space-y-4">
      <Card className="rounded-card !p-3 shadow-card">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            containerClassName="w-40"
            aria-label="Period"
            value={period}
            allowEmpty={false}
            onChange={(v) => {
              setPeriod(v)
              if (v !== 'custom') setRange(periodRange(v))
            }}
            options={[
              { value: 'this-week', label: 'This week' },
              { value: 'last-week', label: 'Last week' },
              { value: 'this-month', label: 'This month' },
              { value: 'last-month', label: 'Last month' },
              { value: 'custom', label: 'Custom dates' },
            ]}
          />
          {period === 'custom' ? (
            <>
              <Input type="date" aria-label="From" containerClassName="w-40" value={from} max={to} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
              <Input type="date" aria-label="To" containerClassName="w-40" value={to} min={from} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
            </>
          ) : null}
          <Select
            containerClassName="w-44"
            aria-label="Hours to count"
            value={status}
            allowEmpty={false}
            onChange={setStatus}
            options={[
              { value: 'approved', label: 'Approved hours' },
              { value: 'all', label: 'All logged hours' },
            ]}
          />
          <SegmentedControl
            size="sm"
            aria-label="Group by"
            value={groupBy}
            onChange={setGroupBy}
            pillClassName="bg-ink"
            className="sm:ml-2"
            options={(isApprover ? ['client', 'project', 'person'] : ['client', 'project']).map((v) => ({ value: v, label: `By ${LABEL[v].toLowerCase()}` }))}
          />
          <Button variant="ghost" rounded="pill" className="sm:ml-auto" onClick={exportEntries} loading={exporting} disabled={!totals?.hours}>
            <Download className="mr-1.5 h-4 w-4" aria-hidden />
            Export CSV
          </Button>
        </div>
      </Card>

      {!isApprover ? <p className="px-1 text-xs text-ink-2">These are your own hours. Managers see the whole team.</p> : null}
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

      {!report ? (
        error ? null : (
          <TableSkeleton card rows={4} columns={5} label="Loading report" />
        )
      ) : (
        <Card className="overflow-hidden rounded-card !p-0 shadow-card">
          {report.rows.length ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 px-5 pb-4 pt-5 text-sm tabular-nums text-ink-2">
                <p>
                  <span className="text-2xl font-semibold tracking-tight text-ink">{fmtH(totals.hours)}</span> total
                </p>
                <p>
                  <span className="font-semibold text-ink">{fmtH(totals.billableHours)}</span> billable ({pct}%)
                </p>
                <p>
                  <span className="font-semibold text-ink">{fmtH(totals.nonBillableHours)}</span> non-billable
                </p>
              </div>
              <Table
                variant="modernEmbedded"
                keyField="key"
                columns={[
                  { key: 'label', label: LABEL[report.groupBy], render: (v) => <span className="text-sm font-semibold text-ink">{v}</span> },
                  { key: 'hours', label: 'Hours', render: num },
                  { key: 'billableHours', label: 'Billable', render: num },
                  { key: 'nonBillableHours', label: 'Non-billable', render: num },
                  {
                    key: 'billablePct',
                    label: 'Billable share',
                    render: (v) => (
                      <span className="flex items-center gap-3">
                        <LoadBar allocated={v} capacity={100} fill={LOGGED} className="max-w-[8rem]" />
                        <span className="w-10 tabular-nums">{v}%</span>
                      </span>
                    ),
                  },
                ]}
                data={report.rows}
              />
            </>
          ) : (
            <EmptyState
              icon={ClipboardList}
              title={status === 'approved' ? 'No approved hours in this period' : 'No hours in this period'}
              description={status === 'approved' ? 'Hours count here once a manager approves the week.' : 'Try another period.'}
              action={
                status === 'approved' ? (
                  <Button variant="outline" rounded="pill" onClick={() => setStatus('all')}>
                    Show all logged hours
                  </Button>
                ) : null
              }
            />
          )}
        </Card>
      )}
    </div>
  )
}
