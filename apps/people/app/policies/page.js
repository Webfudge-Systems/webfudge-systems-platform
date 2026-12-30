'use client'

import { useState } from 'react'
import { Badge, Button, Modal, TabsWithActions } from '@webfudge/ui'
import { BookOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import { DataTable, EmptyState, FormModal, NameCell, Notice, Page, RowAction, RowActions, StatusBadge, screen } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { POLICY_STATUS } from '../../lib/constants'
import { longDate } from '../../lib/format'
import { useAction, useLoad } from '../../lib/useLoad'
import { useViewer } from '../../lib/viewer'

function Policies() {
  const { me, can } = useViewer()
  const hr = can('hr')
  const { data, error, loading, reload } = useLoad(() => peopleApi.policies.list(), [])
  const [search, setSearch] = useState('')
  const [reading, setReading] = useState(null)
  const [editing, setEditing] = useState(null)
  const { busy, error: actionError, run } = useAction(async () => { setReading(null); await reload() })
  const term = search.trim().toLowerCase()
  const rows = (data || []).filter((p) => !term || [p.title, p.category, p.body].some((x) => String(x || '').toLowerCase().includes(term)))
  const mustRead = (p) => p.status === 'published' && p.requiresAck && !p.acknowledged && me.employeeId
  return (
    <Page title="Policies" subtitle="The handbook. Fudge Nexa answers questions from these." breadcrumb={[{ label: 'Policies' }]} actions={hr ? <Button rounded="pill" onClick={() => setEditing({})}><Plus className="mr-2 h-4 w-4" />Add policy</Button> : null}>
      <Notice error={error || actionError} />
      <TabsWithActions variant="pill" showTabs={false} showSearch searchQuery={search} onSearchChange={setSearch} searchPlaceholder="Search policies" />
      <DataTable rows={data ? rows : null} loading={loading} onRowClick={setReading} columns={[
        { key: 'title', title: 'Policy', render: (t, p) => <NameCell title={t} subtitle={p.category} /> },
        { key: 'publishedOn', title: 'Published', render: longDate },
        { key: 'version', title: 'Version' },
        { key: 'acknowledged', title: 'You', render: (a, p) => (!p.requiresAck ? '–' : a ? <Badge variant="success">Read</Badge> : mustRead(p) ? <Badge variant="orange">Please read</Badge> : '–') },
        ...(hr ? [{ key: 'ackCount', title: 'Team', render: (n, p) => (p.requiresAck ? `${n} of ${p.people} read it` : '–') }, { key: 'status', title: 'Status', render: (s) => <StatusBadge status={s} map={POLICY_STATUS} /> }, { key: 'act', title: '', render: (_, p) => <RowActions><RowAction label={`Edit ${p.title}`} icon={Pencil} onClick={() => setEditing(p)} /><RowAction label={`Delete ${p.title}`} icon={Trash2} danger onClick={() => window.confirm(`Delete ${p.title}?`) && run('delete', () => peopleApi.policies.remove(p.id))} /></RowActions> }] : []),
      ]} empty={<EmptyState icon={BookOpen} title="No policies" description={term ? 'Try another word.' : 'Leave, travel, code of conduct: published policies show here.'} />} />
      <Modal isOpen={Boolean(reading)} onClose={() => setReading(null)} title={reading?.title} subtitle={reading?.category} size="xl">
        <div className="max-h-[60vh] overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-ink">{reading?.body || 'No text yet.'}</div>
        <div className="mt-5 flex justify-end gap-2"><Button variant="secondary" rounded="pill" onClick={() => setReading(null)}>Close</Button>{reading && mustRead(reading) ? <Button rounded="pill" disabled={Boolean(busy)} onClick={() => run('ack', () => peopleApi.policies.acknowledge(reading.id))}>I have read this</Button> : null}</div>
      </Modal>
      <FormModal open={editing} size="xl" title={editing?.id ? 'Edit policy' : 'Add policy'} subtitle={editing?.status === 'published' ? 'Changing the text asks everyone to read it again.' : undefined}
        fields={[{ name: 'title', label: 'Title', required: true }, { name: 'category', label: 'Category', placeholder: 'Leave' }, { name: 'body', label: 'Text', type: 'textarea', rows: 12 }, { name: 'status', label: 'Status', type: 'select', options: [['draft', 'Draft, only HR sees it'], ['published', 'Published']], default: 'draft', wide: true }, { name: 'requiresAck', label: 'Everyone has to confirm they read it', type: 'checkbox' }]}
        onClose={() => setEditing(null)} onSubmit={(b) => peopleApi.policies.save(editing?.id, b)} onDone={() => { setEditing(null); reload() }} />
    </Page>
  )
}

export default screen('self', 'Policies', Policies)
