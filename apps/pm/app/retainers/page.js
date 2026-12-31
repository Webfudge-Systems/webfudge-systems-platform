'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Plus, Repeat } from 'lucide-react'
import { Button, Card, EmptyState, InlineNotice, SegmentedControl, TableSkeleton } from '@webfudge/ui'
import DeleteModal from '../../components/DeleteModal'
import PMPageHeader from '../../components/PMPageHeader'
import PeriodNav from '../../components/PeriodNav'
import RetainerModal from '../../components/retainers/RetainerModal'
import RetainerRow from '../../components/retainers/RetainerRow'
import { addMonths, monthKey, monthLabel } from '../../components/retainers/retainerUi'
import { LoadError, plural } from '../../components/shared'
import strapiClient from '../../lib/strapiClient'

const FILTERS = [
  { value: 'all', label: 'All', empty: 'No retainers' },
  { value: 'over', label: 'Used up', empty: 'No retainer is used up' },
  { value: 'warning', label: 'Nearly used up', empty: 'No retainer is nearly used up' },
  { value: 'ok', label: 'On track', empty: 'No retainers on track' },
]
const matches = (r, show) => show === 'all' || r.status?.state === show

export default function RetainersPage() {
  const [month, setMonth] = useState(monthKey)
  const [rows, setRows] = useState(null)
  const [manager, setManager] = useState(false)
  const [show, setShow] = useState('all')
  const [open, setOpen] = useState(() => new Set())
  const [dialog, setDialog] = useState(null) // { kind: 'form' | 'delete', retainer? }
  const [options, setOptions] = useState({ clients: [], projects: [], users: [] })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const latest = useRef(0)

  const load = useCallback(async () => {
    const run = ++latest.current
    setError('')
    try {
      const res = await strapiClient.get('/retainers', { month })
      if (run !== latest.current) return
      setRows(Array.isArray(res?.data) ? res.data : [])
      setManager(Boolean(res?.meta?.manager))
    } catch (e) {
      if (run !== latest.current) return
      setRows(null) // never show another month's numbers under this one
      setError(e?.message || 'Could not load retainers')
    }
  }, [month])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!manager) return
    const list = (request) => request.then((r) => (Array.isArray(r?.data) ? r.data : [])).catch(() => [])
    Promise.all([
      list(strapiClient.get('/client-accounts', { 'pagination[pageSize]': 200 })),
      list(strapiClient.get('/projects', { 'pagination[pageSize]': 200, 'populate[clientAccount][fields][0]': 'id' })),
      list(strapiClient.getOrganizationUsers({ pageSize: 200 })),
    ]).then(([clients, projects, users]) => setOptions({ clients, projects, users }))
  }, [manager])

  const changeMonth = (next) => {
    setNotice('')
    setRows(null)
    setMonth(next)
  }
  const toggle = (id) =>
    setOpen((s) => {
      const next = new Set(s)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const finish = (text) => {
    setDialog(null)
    setNotice(text)
    load()
  }

  const none = rows && !rows.length
  const visible = (rows || []).filter((r) => matches(r, show))
  const over = (rows || []).filter((r) => r.status?.state === 'over').length
  const near = (rows || []).filter((r) => r.status?.state === 'warning').length
  const newButton = (
    <Button rounded="pill" onClick={() => setDialog({ kind: 'form' })}>
      <Plus className="mr-1.5 h-4 w-4" aria-hidden />
      New retainer
    </Button>
  )

  return (
    <div className="space-y-4 p-4 md:p-6">
      <PMPageHeader title="Retainers" subtitle="How much of each client's monthly plan is used, and what is left" showBack={false} hideBreadcrumb />

      {none ? null : (
        <Card className="rounded-card !p-3 shadow-card">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <PeriodNav
              unit="month"
              label={monthLabel(month)}
              onPrevious={() => changeMonth(addMonths(month, -1))}
              onNext={() => changeMonth(addMonths(month, 1))}
              onCurrent={month !== monthKey() ? () => changeMonth(monthKey()) : null}
            />
            <div className="max-w-full overflow-x-auto">
              <SegmentedControl
                size="sm"
                aria-label="Show retainers"
                value={show}
                onChange={setShow}
                pillClassName="bg-ink"
                className="whitespace-nowrap"
                options={FILTERS.map((f) => ({ value: f.value, label: f.label, count: rows ? rows.filter((r) => matches(r, f.value)).length : undefined }))}
              />
            </div>
            {manager ? <div className="sm:ml-auto">{newButton}</div> : null}
          </div>
        </Card>
      )}

      <LoadError message={error} onRetry={load} />
      {notice ? <InlineNotice tone="success">{notice}</InlineNotice> : null}

      {!rows ? (
        error ? null : <TableSkeleton card rows={4} columns={4} label="Loading retainers" />
      ) : (
        <Card className="overflow-hidden rounded-card !p-0 shadow-card">
          {visible.length ? (
            <>
              {show === 'all' ? (
                <p className="border-b border-line px-4 py-3 text-sm text-ink-2 sm:px-6">
                  <span className="font-semibold tabular-nums text-ink">{plural(rows.length, 'retainer')}</span>
                  {over ? <span className="text-rose-ink"> · {over} used up</span> : null}
                  {near ? <span className="text-sand-ink"> · {near} nearly used up</span> : null}
                  {!over && !near ? ', none close to the limit' : null}
                </p>
              ) : null}
              <ul className="divide-y divide-line">
                {visible.map((r) => (
                  <RetainerRow
                    key={r.id}
                    retainer={r}
                    open={open.has(r.id)}
                    onToggle={() => toggle(r.id)}
                    canEdit={manager}
                    onEdit={() => setDialog({ kind: 'form', retainer: r })}
                    onDelete={() => setDialog({ kind: 'delete', retainer: r })}
                  />
                ))}
              </ul>
            </>
          ) : none ? (
            <EmptyState
              icon={Repeat}
              title={manager ? 'Add your first retainer' : 'No retainers yet'}
              description={
                manager
                  ? "Say what a client pays for each month. Hours or finished deliverables are counted for you, and the account manager hears before it runs out."
                  : 'You will see the retainers you manage here.'
              }
              action={manager ? newButton : null}
            />
          ) : (
            <EmptyState icon={Repeat} title={`${FILTERS.find((f) => f.value === show).empty} in ${monthLabel(month)}`} />
          )}
        </Card>
      )}

      {dialog?.kind === 'form' ? (
        <RetainerModal
          {...options}
          retainer={dialog.retainer}
          onClose={() => setDialog(null)}
          onSaved={(name) => finish(dialog.retainer ? `Saved "${name}".` : `Added "${name}".`)}
        />
      ) : null}
      {dialog?.kind === 'delete' ? (
        <DeleteModal
          title="Delete this retainer?"
          request={() => strapiClient.delete(`/retainers/${dialog.retainer.id}`)}
          onClose={() => setDialog(null)}
          onDeleted={() => finish(`Deleted "${dialog.retainer.name}".`)}
        >
          &ldquo;{dialog.retainer.name}&rdquo; stops being counted. Logged hours and tasks stay as they are. This cannot be undone.
        </DeleteModal>
      ) : null}
    </div>
  )
}
