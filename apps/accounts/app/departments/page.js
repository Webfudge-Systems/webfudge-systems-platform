'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Building2, Pencil, ShieldBan, ShieldCheck, Trash2 } from 'lucide-react'
import { Button, ConfirmModal, EmptyState, Input, ListTable, Modal, NameCell, Select, TextCell, Textarea, menuColumn, useSaid } from '@webfudge/ui'
import { KpiRow, Notice, Page, Status, listOf, signedOut } from '../../components/shared'
import { personName } from '../../lib/activity'
import { departmentsService, usersService } from '../../lib/api'

function toRow(row) {
  const lead = row.lead && typeof row.lead === 'object' ? row.lead : null
  const parent = row.parent && typeof row.parent === 'object' ? row.parent : null
  return {
    id: row.id,
    name: row.name || '',
    description: row.description || '',
    isActive: row.isActive !== false,
    leadId: lead ? String(lead.id) : '',
    lead: lead ? personName(lead) : '',
    parentId: parent ? String(parent.id) : '',
    parent: parent?.name || '',
  }
}
const toBody = (row) => ({
  name: row.name.trim(),
  description: row.description.trim() || null,
  isActive: row.isActive,
  lead: row.leadId ? Number(row.leadId) : null,
  parent: row.parentId ? Number(row.parentId) : null,
})
const EMPTY = { name: '', description: '', leadId: '', parentId: '', isActive: true }

function DepartmentModal({ department, departments, users, onClose, onSaved }) {
  const editing = Boolean(department.id)
  const [form, setForm] = useState(department)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  const save = async (e) => {
    e.preventDefault()
    if (form.name.trim().length < 2) return setError('Give the department a name of at least 2 letters.')
    setSaving(true)
    setError('')
    try {
      if (editing) await departmentsService.update(form.id, toBody(form))
      else await departmentsService.create(toBody(form))
      onSaved(`${form.name.trim()} is ${editing ? 'saved' : 'added'}.`)
      onClose()
    } catch (err) {
      setError(err?.message || 'This department could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal isOpen onClose={() => !saving && onClose()} title={editing ? 'Edit department' : 'New department'} icon={Building2} size="md">
      <form onSubmit={save} noValidate className="space-y-4">
        <Input label="Name" required value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="For example, Marketing" autoFocus />
        <Textarea label="Description (optional)" value={form.description} onChange={(e) => set({ description: e.target.value })} rows={2} placeholder="What this department does" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Lead" value={form.leadId} onChange={(v) => set({ leadId: v || '' })} placeholder="No lead" options={users.map((u) => ({ value: String(u.id), label: personName(u) || `User ${u.id}` }))} />
          <Select label="Part of" value={form.parentId} onChange={(v) => set({ parentId: v || '' })} placeholder="No other department" options={departments.filter((d) => d.id !== form.id).map((d) => ({ value: String(d.id), label: d.name }))} />
        </div>
        <Notice error={error} />
        <Modal.Footer>
          <Button type="button" variant="secondary" rounded="pill" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" rounded="pill" loading={saving}>{editing ? 'Save changes' : 'Add department'}</Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}

export default function DepartmentsPage() {
  const [departments, setDepartments] = useState(null)
  const [users, setUsers] = useState([])
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState('all')
  const [open, setOpen] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [note, say] = useSaid()

  const load = useCallback(async () => {
    try {
      const [list, people] = await Promise.all([departmentsService.list(), usersService.list()])
      setDepartments((list || []).map(toRow))
      setUsers(listOf(people).map((m) => m.user || m).filter(Boolean))
      setError(null)
    } catch (e) {
      if (signedOut(e)) return
      setDepartments((d) => d || [])
      setError(e)
    }
  }, [])
  useEffect(() => { load() }, [load])

  const act = async (fn, text) => {
    try {
      await fn()
      say(text)
      await load()
    } catch (e) {
      say(e)
    }
  }

  const all = useMemo(() => departments || [], [departments])
  const active = all.filter((d) => d.isActive).length
  const led = all.filter((d) => d.leadId).length
  const top = all.filter((d) => !d.parentId).length
  const share = (n) => (all.length ? (n / all.length) * 100 : 0)
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return all.filter((d) => (tab === 'all' || (tab === 'active') === d.isActive) && (!q || `${d.name} ${d.description} ${d.lead} ${d.parent}`.toLowerCase().includes(q)))
  }, [all, tab, search])

  const columns = [
    { key: 'name', label: 'Department', width: 340, minWidth: 220, fixed: true, render: (_, d) => <NameCell title={d.name} subtitle={d.description} /> },
    { key: 'lead', label: 'Lead', width: 200, render: (_, d) => <TextCell>{d.lead || 'No lead'}</TextCell> },
    { key: 'parent', label: 'Part of', width: 180, render: (_, d) => <TextCell>{d.parent || '–'}</TextCell> },
    { key: 'status', label: 'Status', width: 130, sortValue: (d) => (d.isActive ? 0 : 1), render: (_, d) => <Status tone={d.isActive ? 'green' : ''}>{d.isActive ? 'Active' : 'Inactive'}</Status> },
    menuColumn((d) => [
      { label: 'Edit', icon: Pencil, onClick: () => setOpen(d) },
      { label: d.isActive ? 'Make inactive' : 'Make active', icon: d.isActive ? ShieldBan : ShieldCheck, onClick: () => act(() => departmentsService.update(d.id, toBody({ ...d, isActive: !d.isActive })), `${d.name} is ${d.isActive ? 'inactive' : 'active'} now.`) },
      { label: 'Delete', icon: Trash2, danger: true, onClick: () => setDeleting(d) },
    ]),
  ]

  return (
    <Page title="Departments" subtitle="How your organization is set up" breadcrumb={[{ label: 'Departments', href: '/departments' }]}>
      <KpiRow loading={!departments} items={[
        { title: 'Departments', value: all.length, subtitle: `${users.length} people to place in them`, onClick: () => setTab('all') },
        { title: 'Active', value: active, subtitle: 'Can be chosen for people', progress: share(active), onClick: () => setTab('active') },
        { title: 'With a lead', value: led, subtitle: led === all.length ? 'Every department has one' : `${all.length - led} without one`, progress: share(led) },
        { title: 'Main departments', value: top, subtitle: 'Not part of another one', progress: share(top) },
      ]} />
      {error ? <Notice error={error} /> : null}
      <ListTable
        id="accounts.departments.v2"
        columns={columns}
        rows={rows}
        loading={!departments}
        onRowClick={setOpen}
        toolbar={{
          tabs: [{ key: 'all', label: 'All departments', badge: String(all.length) }, { key: 'active', label: 'Active', badge: String(active) }, { key: 'inactive', label: 'Inactive', badge: String(all.length - active) }],
          activeTab: tab,
          onTabChange: setTab,
          showSearch: true,
          searchQuery: search,
          onSearchChange: setSearch,
          searchPlaceholder: 'Search departments',
          showAdd: true,
          onAddClick: () => setOpen(EMPTY),
          addTitle: 'New department',
        }}
        empty={search || tab !== 'all'
          ? <EmptyState icon={Building2} title="No departments found" description="Try another search or tab." />
          : <EmptyState icon={Building2} title="No departments yet" description="Group your people to see who works on what." action={<Button rounded="pill" onClick={() => setOpen(EMPTY)}>New department</Button>} />}
      />
      {open ? <DepartmentModal key={open.id || 'new'} department={open} departments={all} users={users} onClose={() => setOpen(null)} onSaved={(text) => { say(text); load() }} /> : null}
      <ConfirmModal
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={`Delete ${deleting?.name || 'this department'}?`}
        text="People in it stay, but they may need a new department. This cannot be undone."
        yes="Delete department"
        onYes={() => act(() => departmentsService.delete(deleting.id), `${deleting.name} is deleted.`)}
      />
      {note}
    </Page>
  )
}
