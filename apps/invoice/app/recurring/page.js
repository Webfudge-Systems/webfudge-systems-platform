'use client'

import { useState } from 'react'
import { Pause, Pencil, Play, Plus, Repeat, Trash2 } from 'lucide-react'
import { Button, ConfirmModal, EmptyState, InlineNotice, TabsWithActions, billingToday, draftFromInvoice, draftTotals } from '@webfudge/ui'
import { ScheduleModal } from '../../components/ScheduleModal'
import { DataTable, MoneyCell, NameCell, Notice, Page, RowMenu, StatusBadge, TextCell, useSaid } from '../../components/shared'
import { recurringApi } from '../../lib/api'
import { billingService } from '../../lib/billing'
import { repeatWords, shortDate, shortMoney, whoOf } from '../../lib/format'
import { useApi } from '../../lib/useApi'

const STATUS = { ACTIVE: ['On', 'success'], PAUSED: ['Paused', 'warning'], ENDED: ['Ended', 'default'] }
const TABS = [['ALL', 'All'], ['ACTIVE', 'On'], ['PAUSED', 'Paused'], ['ENDED', 'Ended']]

export default function RecurringPage() {
  const { data, error, loading, reload } = useApi(() => recurringApi.all(), [])
  const lists = useApi(async () => {
    const [people, products, settings] = await Promise.all([billingService.customers(), billingService.products().catch(() => []), billingService.settings()])
    return { people, products, settings: settings.data }
  }, [])
  const [added, setAdded] = useState([])
  const [tab, setTab] = useState('ALL')
  const [dialog, setDialog] = useState({ kind: null, schedule: null })
  const [running, setRunning] = useState(false)
  const [note, say] = useSaid()
  const all = data || []
  const waiting = loading && !data
  const due = all.filter((r) => r.status === 'ACTIVE' && r.nextRunOn && r.nextRunOn <= billingToday())
  const show = (kind, schedule = null) => setDialog({ kind, schedule })
  const close = () => setDialog((d) => ({ ...d, kind: null }))
  const act = async (fn, words) => { try { await fn(); say(words); reload() } catch (e) { say(e) } }
  const runDue = async () => {
    setRunning(true)
    await act(async () => { await recurringApi.runDue() }, `${due.length === 1 ? 'The invoice is' : 'The invoices are'} made. Find ${due.length === 1 ? 'it' : 'them'} in Invoices.`)
    setRunning(false)
  }

  const columns = [
    { key: 'name', label: 'For', render: (_, r) => <NameCell title={whoOf(r.template)} subtitle={r.name} /> },
    {
      key: 'frequency', label: 'When',
      render: (_, r) => (
        <div className="whitespace-nowrap">
          <p className="text-sm text-ink">{repeatWords(r.frequency, r.nextRunOn)}</p>
          <p className="text-xs text-ink-2">{r.status === 'ACTIVE' ? `Next on ${shortDate(r.nextRunOn)}` : r.lastRunOn ? `Last made on ${shortDate(r.lastRunOn)}` : 'None made yet'}</p>
        </div>
      ),
    },
    { key: 'autoSend', label: 'Each invoice', render: (v) => <TextCell>{v ? 'Emailed to the customer' : 'Saved as a draft'}</TextCell> },
    { key: 'amount', label: 'Amount', render: (_, r) => <MoneyCell>{shortMoney(draftTotals(draftFromInvoice(r.template || {})).total, r.template?.currency)}</MoneyCell> },
    { key: 'status', label: 'Status', render: (v) => <StatusBadge status={v} map={STATUS} /> },
    {
      key: 'actions', label: '',
      render: (_, r) => (
        <RowMenu
          label={`More for ${r.name}`}
          items={[
            lists.data && { label: 'Edit', icon: Pencil, onClick: () => show('edit', r) },
            r.status === 'ACTIVE' && { label: 'Pause', icon: Pause, onClick: () => act(() => recurringApi.save(r.id, { status: 'PAUSED' }), 'Paused. No new invoices until you turn it on again.') },
            r.status === 'PAUSED' && { label: 'Turn on', icon: Play, onClick: () => act(() => recurringApi.save(r.id, { status: 'ACTIVE' }), 'Turned on.') },
            { label: 'Delete', icon: Trash2, danger: true, onClick: () => show('delete', r) },
          ]}
        />
      ),
    },
  ]
  const add = (variant) => <Button variant={variant} rounded="pill" disabled={!lists.data} onClick={() => show('edit')}><Plus className="mr-1.5 h-4 w-4" aria-hidden />New recurring invoice</Button>

  return (
    <Page title="Recurring" subtitle="Invoices that repeat, such as a monthly fee." breadcrumb={[{ label: 'Recurring', href: '/recurring' }]} actions={add('primary')}>
      <Notice error={error || lists.error} />
      {due.length ? (
        <InlineNotice tone="warning">
          <span className="flex flex-wrap items-center justify-between gap-3">
            <span>{due.length === 1 ? '1 invoice is due to be made.' : `${due.length} recurring invoices are due.`} They are not made on their own yet.</span>
            <Button variant="secondary" size="sm" rounded="pill" loading={running} onClick={runDue}>{due.length === 1 ? 'Make it now' : 'Make them now'}</Button>
          </span>
        </InlineNotice>
      ) : null}
      {waiting || all.length ? (
        <TabsWithActions tabs={TABS.map(([key, label]) => ({ key, label, badge: waiting ? '' : String(key === 'ALL' ? all.length : all.filter((r) => r.status === key).length) }))} activeTab={tab} onTabChange={setTab} />
      ) : null}
      <DataTable
        columns={columns} rows={all.filter((r) => tab === 'ALL' || r.status === tab)} loading={waiting} onRowClick={(r) => lists.data && show('edit', r)}
        empty={all.length
          ? <EmptyState icon={Repeat} title="Nothing here" description="No recurring invoices with this status." />
          : <EmptyState icon={Repeat} title="No recurring invoices yet" description="Set one up for work you bill every month. When it is due, you make the invoice here with one click." action={add('secondary')} />}
      />
      {note}
      {lists.data ? (
        <ScheduleModal
          isOpen={dialog.kind === 'edit'} onClose={close} schedule={dialog.schedule}
          people={{ ...lists.data.people, data: [...added, ...lists.data.people.data] }} products={lists.data.products} settings={lists.data.settings}
          onPeopleChange={(c) => setAdded((x) => [c, ...x])} onSaved={(words) => { say(words); reload() }}
        />
      ) : null}
      <ConfirmModal isOpen={dialog.kind === 'delete'} onClose={close} title={`Delete ${dialog.schedule?.name || 'this'}?`} text="No more invoices are made from it. The ones you already have stay." yes="Delete" no="Keep" onYes={() => act(() => recurringApi.remove(dialog.schedule.id), 'Deleted.')} />
    </Page>
  )
}
