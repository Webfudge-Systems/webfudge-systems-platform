'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Eye, Pencil, Shield, Trash2 } from 'lucide-react'
import { Button, ConfirmModal, EmptyState, Input, ListTable, Modal, NameCell, Select, TextCell, Textarea, menuColumn, useSaid } from '@webfudge/ui'
import { KpiRow, Notice, Page, Status, signedOut } from '../../components/shared'
import { isOrganizationAdmin } from '../../lib/accountsAccess'
import { rolesService } from '../../lib/api'
import { ACCESS_OPTIONS, CRM_MODULES, PM_MODULES, appLevel, emptyPermissionsDraft } from '../../lib/constants/rbacMatrix'

const APPS = [
  { key: 'crm', label: 'Fudge Grow', modules: CRM_MODULES },
  { key: 'pm', label: 'Fudge Work', modules: PM_MODULES },
]

const clone = (permissions) => JSON.parse(JSON.stringify(permissions || emptyPermissionsDraft()))

function preset(access, overrides = {}) {
  const draft = emptyPermissionsDraft()
  for (const { key, modules } of APPS) for (const m of Object.keys(modules)) draft[key].modules[m] = { access: overrides[key]?.[m] || access }
  return draft
}

const PRESETS = [
  {
    label: 'Member',
    matrix: preset('read', {
      crm: { leads: 'write', companies: 'write', contacts: 'write', meetings: 'write', calendar: 'write', client_invoices: 'none', proposals: 'none', settings: 'none' },
      pm: { projects: 'write', tasks: 'write', my_tasks: 'write', calendar: 'write', settings: 'none' },
    }),
  },
  { label: 'Manager', matrix: preset('manage', { crm: { settings: 'read' }, pm: { settings: 'read' } }) },
  { label: 'Admin', matrix: preset('manage') },
]

/** One app's pages, each with what the role may do there. */
function AppPermissions({ label, modules, draft, onChange, readOnly }) {
  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-ink">{label}</h3>
        {readOnly ? null : (
          <Select
            aria-label={`Set all of ${label}`}
            value=""
            placeholder="Set all"
            allowEmpty={false}
            options={ACCESS_OPTIONS}
            onChange={(v) => v && Object.keys(modules).forEach((m) => onChange(m, v))}
            containerClassName="w-36 shrink-0"
          />
        )}
      </div>
      <ul className="mt-2 divide-y divide-line">
        {Object.entries(modules).map(([key, title]) => {
          const access = draft?.modules?.[key]?.access || 'none'
          return (
            <li key={key} className="flex min-h-[52px] items-center justify-between gap-3 py-1.5">
              <span className="min-w-0 truncate text-[13px] text-ink">{title}</span>
              {readOnly
                ? <span className={`text-[13px] ${access === 'none' ? 'text-ink-3' : 'font-medium text-ink'}`}>{ACCESS_OPTIONS.find((o) => o.value === access)?.label}</span>
                : <Select aria-label={`${label}: ${title}`} value={access} onChange={(v) => onChange(key, v)} options={ACCESS_OPTIONS} allowEmpty={false} containerClassName="w-36 shrink-0" />}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Look at a role, change one, or make a new one (from scratch or from a copy). */
function RoleModal({ open, onClose, onSaved }) {
  const { mode, role } = open
  const readOnly = mode === 'view'
  const [name, setName] = useState(mode === 'create' ? (role ? `${role.name} copy` : '') : role.name || '')
  const [description, setDescription] = useState(role?.description || '')
  const [matrix, setMatrix] = useState(() => clone(role?.permissions))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const change = (app) => (module, access) => setMatrix((prev) => ({ ...prev, [app]: { ...prev[app], modules: { ...prev[app]?.modules, [module]: { access } } } }))

  const save = async (e) => {
    e.preventDefault()
    if (!name.trim()) return setError('Give the role a name.')
    setSaving(true)
    setError('')
    try {
      const body = { name: name.trim(), description: description.trim(), permissions: matrix }
      if (mode === 'edit') await rolesService.update(role.id, body)
      else await rolesService.create(body)
      onSaved(mode === 'edit' ? `${body.name} is saved.` : `${body.name} is ready to give to people.`)
      onClose()
    } catch (err) {
      setError(err?.message || 'This role could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={() => !saving && onClose()}
      icon={Shield}
      size="xl"
      title={readOnly ? role.name : mode === 'edit' ? 'Edit role' : 'New role'}
      subtitle={readOnly ? role.description || 'A built-in role. Copy it to make your own version.' : 'Choose what people with this role can see and do'}
    >
      <form onSubmit={save} noValidate className="space-y-6">
        {readOnly ? null : (
          <>
            <Input label="Name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="For example, Sales lead" autoFocus />
            <Textarea label="What is it for? (optional)" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="Who should have this role" />
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-medium text-ink-2">Start from</span>
              {PRESETS.map((p) => <Button key={p.label} type="button" variant="secondary" size="sm" rounded="pill" onClick={() => setMatrix(clone(p.matrix))}>{p.label}</Button>)}
            </div>
          </>
        )}
        <div className="grid grid-cols-1 gap-x-10 gap-y-6 md:grid-cols-2">
          {APPS.map((app) => <AppPermissions key={app.key} {...app} draft={matrix[app.key]} onChange={change(app.key)} readOnly={readOnly} />)}
        </div>
        <Notice error={error} />
        <Modal.Footer>
          <Button type="button" variant="secondary" rounded="pill" disabled={saving} onClick={onClose}>{readOnly ? 'Close' : 'Cancel'}</Button>
          {readOnly ? null : <Button type="submit" rounded="pill" loading={saving}>{mode === 'edit' ? 'Save changes' : 'Create role'}</Button>}
        </Modal.Footer>
      </form>
    </Modal>
  )
}

export default function RolesPage() {
  const [roles, setRoles] = useState(null)
  const [error, setError] = useState(null)
  const [canEdit, setCanEdit] = useState(false)
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState('all')
  const [open, setOpen] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [note, say] = useSaid()

  const load = useCallback(async () => {
    try {
      setRoles(await rolesService.listForOrg())
      setError(null)
    } catch (e) {
      if (signedOut(e)) return
      setRoles((r) => r || [])
      setError(e)
    }
  }, [])
  useEffect(() => { setCanEdit(isOrganizationAdmin()); load() }, [load])

  const all = useMemo(() => roles || [], [roles])
  const custom = all.filter((r) => !r.isSystem).length
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return all.filter((r) => (tab === 'all' || (tab === 'system') === Boolean(r.isSystem)) && (!q || `${r.name} ${r.description || ''}`.toLowerCase().includes(q)))
  }, [all, tab, search])

  const show = (role) => setOpen({ mode: role.isSystem || !canEdit ? 'view' : 'edit', role })
  const levelColumn = ({ key, label }) => ({ key, label, width: 150, sortValue: (r) => appLevel(r.permissions?.[key]).rank, render: (_, r) => <TextCell>{appLevel(r.permissions?.[key]).label}</TextCell> })
  const columns = [
    { key: 'name', label: 'Role', width: 380, minWidth: 220, fixed: true, render: (_, r) => <NameCell title={r.name} subtitle={r.description} wide /> },
    { key: 'type', label: 'Made by', width: 150, sortValue: (r) => (r.isSystem ? 1 : 0), render: (_, r) => (r.isSystem ? <Status>Built in</Status> : <Status tone="green">Your team</Status>) },
    ...APPS.map(levelColumn),
    menuColumn((r) => [
      r.isSystem || !canEdit ? { label: 'See permissions', icon: Eye, onClick: () => setOpen({ mode: 'view', role: r }) } : { label: 'Edit', icon: Pencil, onClick: () => setOpen({ mode: 'edit', role: r }) },
      canEdit && { label: 'Make a copy', icon: Copy, onClick: () => setOpen({ mode: 'create', role: r }) },
      canEdit && !r.isSystem && { label: 'Delete', icon: Trash2, danger: true, onClick: () => setDeleting(r) },
    ]),
  ]

  return (
    <Page title="Roles & permissions" subtitle="What each role can see and do" breadcrumb={[{ label: 'Roles & permissions', href: '/roles' }]}>
      <KpiRow loading={!roles} items={[
          { title: 'Roles', value: all.length, subtitle: 'For the people you invite', onClick: () => setTab('all') },
          { title: 'Built in', value: all.length - custom, subtitle: 'Ready to use, cannot be changed', progress: all.length ? ((all.length - custom) / all.length) * 100 : 0, onClick: () => setTab('system') },
          { title: 'Made by your team', value: custom, subtitle: custom ? 'Change them any time' : 'None yet', progress: all.length ? (custom / all.length) * 100 : 0, onClick: () => setTab('custom') },
          { title: 'With full access', value: all.filter((r) => APPS.every((a) => appLevel(r.permissions?.[a.key]).label === 'Full access')).length, subtitle: 'In both Fudge Grow and Fudge Work' },
      ]} />
      {error ? <Notice error={error} /> : null}
      <ListTable
        id="accounts.roles.v2"
        columns={columns}
        rows={rows}
        loading={!roles}
        onRowClick={show}
        toolbar={{
          tabs: [{ key: 'all', label: 'All roles', badge: String(all.length) }, { key: 'system', label: 'Built in', badge: String(all.length - custom) }, { key: 'custom', label: 'Your team’s', badge: String(custom) }],
          activeTab: tab,
          onTabChange: setTab,
          showSearch: true,
          searchQuery: search,
          onSearchChange: setSearch,
          searchPlaceholder: 'Search roles',
          showAdd: canEdit,
          onAddClick: () => setOpen({ mode: 'create' }),
          addTitle: 'New role',
        }}
        empty={tab === 'custom' && !search
          ? <EmptyState icon={Shield} title="No roles of your own yet" description="Make one when the built-in roles do not fit." action={canEdit ? <Button rounded="pill" onClick={() => setOpen({ mode: 'create' })}>New role</Button> : null} />
          : <EmptyState icon={Shield} title="No roles found" description="Try another search." />}
      />
      {open ? <RoleModal key={`${open.mode}-${open.role?.id}`} open={open} onClose={() => setOpen(null)} onSaved={(text) => { say(text); load() }} /> : null}
      <ConfirmModal
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={`Delete ${deleting?.name || 'this role'}?`}
        text="Give the people who have it another role first. This cannot be undone."
        yes="Delete role"
        onYes={async () => {
          try {
            await rolesService.delete(deleting.id)
            say(`${deleting.name} is deleted.`)
            await load()
          } catch (e) {
            say(e)
          }
        }}
      />
      {note}
    </Page>
  )
}
