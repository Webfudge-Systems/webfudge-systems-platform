'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ClipboardList, Download } from 'lucide-react'
import { ActivitiesTimeline, Button, EmptyState, FilterModal, Input, ListTable, Modal, NameCell, Select, TextCell, downloadTableCsv } from '@webfudge/ui'
import { Notice, Page, listOf, signedOut } from '../../components/shared'
import { ACTIVITY_APPS, activityApp, activitySubject, activityVerb, personName } from '../../lib/activity'
import { auditService } from '../../lib/api'

const PAGE = 100 // the most the server gives at once
const PAGES = 5
const NO_FILTERS = { person: '', action: '', subject: '', from: '', to: '' }
/** Records whose own history can be asked for, and the name the server knows them by. */
const HISTORY = { contact: 'contactId', lead_company: 'leadCompanyId', deal: 'dealId', client_account: 'clientAccountId', meeting: 'meetingId', task: 'taskId', project: 'projectId' }

const when = (date) => new Date(date).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const dayOf = (date) => new Date(date).toLocaleDateString('en-CA')
const shown = (value) => (value == null || value === '' ? 'Empty' : typeof value === 'object' ? value.name || value.label || 'Changed' : String(value))

function toRow(entry) {
  const a = entry.attributes ? { id: entry.id, ...entry.attributes } : entry
  let meta = a.meta || {}
  if (typeof meta === 'string') { try { meta = JSON.parse(meta) || {} } catch { meta = {} } }
  const action = String(a.action || 'update').toLowerCase()
  const subject = String(a.subjectType || '').toLowerCase()
  return {
    id: a.id,
    action,
    subject,
    subjectId: a.subjectId,
    title: a.summary || `${activityVerb(action)} ${activitySubject(subject).toLowerCase()}`,
    person: personName(a.actor) || 'Fudge OS',
    app: activityApp(subject),
    createdAt: a.createdAt,
    changes: Array.isArray(meta.changes) ? meta.changes : [],
  }
}

/** One thing that happened: who, what changed, and the rest of that record's history. */
function ActivityModal({ row, onClose }) {
  const key = HISTORY[row.subject]
  const [history, setHistory] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!key || !row.subjectId) return undefined
    let alive = true
    auditService.entityTimeline({ [key]: row.subjectId, limit: 50 }).then(({ data }) => alive && setHistory(data)).catch((e) => alive && setError(e.message || 'The history could not be loaded.'))
    return () => { alive = false }
  }, [key, row.subjectId])

  return (
    <Modal isOpen onClose={onClose} title={row.title} subtitle={`${row.person}, ${when(row.createdAt)}`} icon={ClipboardList} size="lg">
      <div className="space-y-6">
        {row.changes.length ? (
          <section>
            <h3 className="text-sm font-semibold text-ink">What changed</h3>
            <ul className="mt-2 divide-y divide-line">
              {row.changes.map((c, i) => (
                <li key={c.key || i} className="grid gap-1 py-2.5 text-sm sm:grid-cols-[160px_1fr] sm:gap-4">
                  <span className="text-ink-2">{c.label || activitySubject(c.key)}</span>
                  <span className="min-w-0 break-words text-ink"><span className="text-ink-2">{shown(c.before)}</span> → <span className="font-medium">{shown(c.after)}</span></span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {key && row.subjectId ? (
          <section>
            <h3 className="mb-3 text-sm font-semibold text-ink">Everything on this {activitySubject(row.subject).toLowerCase()}</h3>
            <ActivitiesTimeline items={history || []} loading={!history && !error} error={error} selectedItemId={row.id} collapseAfter={8} />
          </section>
        ) : row.changes.length ? null : <p className="text-sm text-ink-2">Nothing more was saved about this.</p>}
      </div>
    </Modal>
  )
}

export default function ActivityLogPage() {
  const [log, setLog] = useState(null)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState('all')
  const [filters, setFilters] = useState(NO_FILTERS)
  const [filtering, setFiltering] = useState(false)
  const [open, setOpen] = useState(null)

  const load = useCallback(async () => {
    setError(null)
    setLog(null)
    try {
      const first = await auditService.list({ page: 1, pageSize: PAGE })
      const more = Math.min(PAGES, Math.ceil(first.total / PAGE)) - 1
      const rest = await Promise.all(Array.from({ length: Math.max(0, more) }, (_, i) => auditService.list({ page: i + 2, pageSize: PAGE })))
      // Something new while the pages load would show twice, so each record counts once.
      const byId = new Map([first, ...rest].flatMap((r) => listOf(r.rows)).map((r) => [r.id, toRow(r)]))
      setLog({ rows: [...byId.values()], total: first.total })
    } catch (e) {
      if (signedOut(e)) return
      setLog({ rows: [], total: 0 })
      setError(e)
    }
  }, [])
  useEffect(() => { load() }, [load])

  const all = useMemo(() => log?.rows || [], [log])
  const options = (key, label = (v) => v) => [...new Set(all.map((r) => r[key]).filter(Boolean))].map((value) => ({ value, label: label(value) })).sort((a, b) => a.label.localeCompare(b.label))
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return all.filter((r) => {
      if (tab !== 'all' && r.app !== tab) return false
      if (['person', 'action', 'subject'].some((k) => filters[k] && r[k] !== filters[k])) return false
      if ((filters.from && dayOf(r.createdAt) < filters.from) || (filters.to && dayOf(r.createdAt) > filters.to)) return false
      return !q || `${r.title} ${r.person} ${activitySubject(r.subject)}`.toLowerCase().includes(q)
    })
  }, [all, tab, filters, search])

  const columns = [
    { key: 'title', label: 'What happened', width: 420, minWidth: 260, fixed: true, render: (_, r) => <NameCell title={r.title} subtitle={r.person} initial={r.person} wide /> },
    { key: 'subject', label: 'Record', width: 160, sortValue: (r) => activitySubject(r.subject), render: (_, r) => <TextCell>{activitySubject(r.subject)}</TextCell> },
    { key: 'app', label: 'App', width: 140, render: (_, r) => <TextCell>{ACTIVITY_APPS[r.app]}</TextCell> },
    { key: 'createdAt', label: 'When', width: 200, sortValue: (r) => new Date(r.createdAt).getTime(), render: (_, r) => <TextCell>{when(r.createdAt)}</TextCell> },
  ]
  const save = () => downloadTableCsv({
    title: 'Activity log',
    rows,
    columns: [
      { key: 'when', label: 'When', value: (r) => when(r.createdAt) },
      { key: 'person', label: 'Person' },
      { key: 'title', label: 'What happened' },
      { key: 'subject', label: 'Record', value: (r) => activitySubject(r.subject) },
      { key: 'app', label: 'App', value: (r) => ACTIVITY_APPS[r.app] },
    ],
  }, { title: 'Fudge OS' })

  return (
    <Page title="Activity log" subtitle="Who did what, newest first" breadcrumb={[{ label: 'Activity log', href: '/audit-logs' }]}>
      {error ? <Notice error={error} /> : null}
      <ListTable
        id="accounts.activity.v2"
        columns={columns}
        rows={rows}
        loading={!log}
        onRowClick={setOpen}
        summary={log && log.total > all.length ? `The newest ${all.length} of ${log.total.toLocaleString('en-IN')} are shown` : null}
        toolbar={{
          tabs: [{ key: 'all', label: 'All', badge: String(all.length) }, ...Object.entries(ACTIVITY_APPS).map(([key, label]) => ({ key, label, badge: String(all.filter((r) => r.app === key).length) }))],
          activeTab: tab,
          onTabChange: setTab,
          showSearch: true,
          searchQuery: search,
          onSearchChange: setSearch,
          searchPlaceholder: 'Search activity',
          showFilter: true,
          onFilterClick: () => setFiltering(true),
          filterTitle: Object.values(filters).some(Boolean) ? 'Filters are on' : 'Filter',
          showRefresh: true,
          onRefreshClick: load,
          refreshing: !log,
          actions: <Button variant="secondary" rounded="pill" className="!w-10 !px-0" aria-label="Download as CSV" title="Download as CSV" disabled={!rows.length} onClick={save}><Download className="h-4 w-4" aria-hidden /></Button>,
        }}
        empty={<EmptyState icon={ClipboardList} title={all.length ? 'Nothing found' : 'No activity yet'} description={all.length ? 'Try another search or filter.' : 'What your team does in the apps shows up here.'} />}
      />
      <FilterModal isOpen={filtering} onClose={() => setFiltering(false)} title="Filter activity" value={filters} none={NO_FILTERS} onApply={setFilters}>
        {(draft, set) => (
          <>
            <Select label="Person" value={draft.person} onChange={(person) => set({ person: person || '' })} options={options('person')} placeholder="Anyone" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="What they did" value={draft.action} onChange={(action) => set({ action: action || '' })} options={options('action', activityVerb)} placeholder="Anything" />
              <Select label="Record" value={draft.subject} onChange={(subject) => set({ subject: subject || '' })} options={options('subject', activitySubject)} placeholder="Any record" />
              <Input label="From" type="date" value={draft.from} max={draft.to || undefined} onChange={(e) => set({ from: e.target.value })} />
              <Input label="To" type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => set({ to: e.target.value })} />
            </div>
          </>
        )}
      </FilterModal>
      {open ? <ActivityModal key={open.id} row={open} onClose={() => setOpen(null)} /> : null}
    </Page>
  )
}
