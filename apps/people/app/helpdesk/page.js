'use client'

import { useState } from 'react'
import { Button, Modal, TabsWithActions, Textarea } from '@webfudge/ui'
import { LifeBuoy, Plus } from 'lucide-react'
import { DataTable, EmptyState, Facts, FormModal, NameCell, Notice, Page, PersonCell, StatusBadge, screen } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { PRIORITY, TICKET_CATEGORY, TICKET_STATUS, labelOf, statusOptions } from '../../lib/constants'
import { dateTime } from '../../lib/format'
import { useAction, useLoad } from '../../lib/useLoad'
import { useViewer } from '../../lib/viewer'

function Thread({ ticket, hr, onChange }) {
  const [message, setMessage] = useState('')
  const { busy, error, run } = useAction((t) => { setMessage(''); onChange(t) })
  const send = (status) => run('send', () => peopleApi.tickets.reply(ticket.id, { message, status }))
  return (
    <div className="space-y-5">
      <Facts items={[['From', ticket.employee?.name], ['About', labelOf(TICKET_CATEGORY, ticket.category)], ['Answer due', dateTime(ticket.dueAt)]]} columns="grid-cols-3" />
      {ticket.description ? <p className="whitespace-pre-wrap text-sm text-ink">{ticket.description}</p> : null}
      <ul className="max-h-72 space-y-3 overflow-y-auto">{(ticket.replies || []).map((r, i) => <li key={i} className={`rounded-ctl p-3 ${r.by === 'hr' ? 'bg-accent-soft' : 'bg-canvas'}`}><p className="text-xs text-ink-2">{r.name}, {dateTime(r.at)}</p><p className="mt-1 whitespace-pre-wrap text-sm text-ink">{r.message}</p></li>)}</ul>
      <Textarea label="Reply" value={message} onChange={(e) => setMessage(e.target.value)} />
      <Notice error={error} />
      <div className="flex justify-end gap-2">
        {ticket.status !== 'resolved' ? <Button variant="secondary" rounded="pill" disabled={Boolean(busy)} onClick={() => send('resolved')}>Mark as resolved</Button> : <Button variant="secondary" rounded="pill" disabled={Boolean(busy)} onClick={() => send('open')}>Open again</Button>}
        <Button loading={Boolean(busy)} rounded="pill" disabled={Boolean(busy) || !message.trim()} onClick={() => send(hr && ticket.status === 'open' ? 'in_progress' : undefined)}>{busy ? 'Sending…' : 'Send reply'}</Button>
      </div>
    </div>
  )
}

function Helpdesk() {
  const { me, can } = useViewer()
  const hr = can('hr')
  const { data, error, loading, reload } = useLoad(() => peopleApi.tickets.list(), [])
  const [tab, setTab] = useState('waiting')
  const [open, setOpen] = useState(null)
  const [asking, setAsking] = useState(false)
  const inTab = (t, k) => (k === 'resolved' ? t.status === 'resolved' : t.status !== 'resolved')
  const all = data || []
  return (
    <Page title="Helpdesk" subtitle={hr ? 'Questions from the team, with a due time for each.' : 'Ask HR anything. Confidential concerns are seen only by HR and admins.'} breadcrumb={[{ label: 'Helpdesk' }]} actions={me.employeeId ? <Button rounded="pill" onClick={() => setAsking(true)}><Plus className="mr-2 h-4 w-4" />Ask HR</Button> : null}>
      <Notice error={error} />
      <TabsWithActions variant="pill" activeTab={tab} onTabChange={setTab} tabs={[['waiting', 'Open'], ['resolved', 'Resolved']].map(([key, label]) => ({ key, label, badge: all.filter((t) => inTab(t, key)).length }))} />
      <DataTable rows={data ? all.filter((t) => inTab(t, tab)) : null} loading={loading} onRowClick={setOpen} columns={[
        hr && { key: 'employee', title: 'Person', render: (e) => <PersonCell person={e} /> },
        { key: 'subject', title: 'Request', render: (s, t) => <NameCell title={s} subtitle={labelOf(TICKET_CATEGORY, t.category)} /> },
        { key: 'priority', title: 'Priority', render: (p) => <StatusBadge status={p} map={PRIORITY} /> },
        { key: 'dueAt', title: 'Answer due', render: (d, t) => <span className={t.status !== 'resolved' && new Date(d) < new Date() ? 'text-rose-ink' : ''}>{dateTime(d)}</span> },
        { key: 'status', title: 'Status', render: (s) => <StatusBadge status={s} map={TICKET_STATUS} /> },
      ].filter(Boolean)} empty={<EmptyState icon={LifeBuoy} title="No requests here" description="Questions about pay, leave, documents and more." />} />
      <Modal isOpen={Boolean(open)} onClose={() => setOpen(null)} title={open?.subject} size="lg">{open ? <Thread ticket={open} hr={hr} onChange={(t) => { setOpen(t); reload() }} /> : null}</Modal>
      <FormModal open={asking && {}} title="Ask HR" submitLabel="Send"
        fields={[{ name: 'subject', label: 'Subject', required: true, wide: true }, { name: 'category', label: 'About', type: 'select', options: TICKET_CATEGORY, default: 'other' }, { name: 'priority', label: 'Priority', type: 'select', options: statusOptions(PRIORITY), default: 'normal' }, { name: 'description', label: 'Details', type: 'textarea', rows: 5 }]}
        onClose={() => setAsking(false)} onSubmit={peopleApi.tickets.create} onDone={() => { setAsking(false); reload() }} />
    </Page>
  )
}

export default screen('self', 'Helpdesk', Helpdesk)
