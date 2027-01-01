'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Mail, Pencil, ShieldBan, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react'
import { Button, Checkbox, EmptyState, Input, ListTable, Modal, NameCell, PasswordInput, Select, TextCell, formatTableDate, menuColumn, useSaid } from '@webfudge/ui'
import DepartmentPillMultiSelect from '../../components/DepartmentPillMultiSelect'
import TransferUserSelect from '../../components/TransferUserSelect'
import { KpiRow, Notice, Page, Status, listOf, signedOut } from '../../components/shared'
import { isOrganizationAdmin } from '../../lib/accountsAccess'
import { personName } from '../../lib/activity'
import { departmentsService, rolesService, usersService } from '../../lib/api'
import { memberStatus } from '../../lib/teamReport'

const STATUS = { active: { label: 'Active', tone: 'green' }, invited: { label: 'Invited', tone: 'orange' }, suspended: { label: 'Suspended', tone: 'red' } }
const DEFAULT_ROLES = [{ code: 'admin', name: 'Admin' }, { code: 'manager', name: 'Manager' }, { code: 'member', name: 'Member' }]

const nameOf = (u) => personName(u) || 'Unknown user'
const roleName = (u) => u.role?.name || u.role || 'Member'
/** Roles saved for the organization go by id, the built-in ones by code. */
const roleValue = (r) => (r?.id ? `id:${r.id}` : `code:${String(r?.code || 'member').toLowerCase()}`)
const roleBody = (value) => (value.startsWith('id:') ? { roleId: value.slice(3), roleCode: undefined } : { roleId: undefined, roleCode: value.slice(5) || 'member' })

function departmentIdsOf(user) {
  const list = Array.isArray(user.departmentIds) ? user.departmentIds : (user.departments || []).map((d) => d?.id ?? d)
  return list.map(Number).filter(Number.isFinite)
}
function departmentNames(user, catalog) {
  const names = new Map([...catalog, ...(user.departments || []).filter((d) => d?.name)].map((d) => [Number(d.id), d.name]))
  return departmentIdsOf(user).map((id) => names.get(id)).filter(Boolean).join(', ')
}

/** Role and departments: the part that inviting and editing share. */
function PlaceFields({ form, set, roles, departments }) {
  const toggle = (id) => {
    const ids = form.departmentIds.includes(id) ? form.departmentIds.filter((d) => d !== id) : [...form.departmentIds, id]
    set({ departmentIds: ids, primaryDepartmentId: ids.includes(form.primaryDepartmentId) ? form.primaryDepartmentId : ids[0] ?? null })
  }
  return (
    <>
      <Select label="Role" value={form.role} onChange={(role) => set({ role })} options={roles.map((r) => ({ value: roleValue(r), label: r.name }))} allowEmpty={false} />
      <div>
        <p className="mb-1.5 text-xs font-medium text-ink-2">Departments</p>
        <DepartmentPillMultiSelect departments={departments} selectedIds={form.departmentIds} primaryId={form.primaryDepartmentId} onToggle={toggle} onPrimaryChange={(id) => set({ primaryDepartmentId: id })} />
      </div>
    </>
  )
}

function InviteModal({ roles, departments, onClose, onSaved }) {
  const [form, setForm] = useState({ email: '', role: roleValue(roles.find((r) => String(r.code).toLowerCase() === 'member') || roles[0]), departmentIds: [], primaryDepartmentId: null, direct: false, password: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  const save = async (e) => {
    e.preventDefault()
    const email = form.email.trim().toLowerCase()
    if (!email) return setError(new Error('Add an email address.'))
    setSaving(true)
    setError(null)
    try {
      await usersService.invite({
        email,
        ...roleBody(form.role),
        directAdd: form.direct,
        directPassword: form.password.trim() || undefined,
        sendWelcomeEmail: true,
        departmentIds: form.departmentIds,
        primaryDepartmentId: form.primaryDepartmentId,
      })
      onSaved(form.direct ? `${email} is added.` : `Invitation sent to ${email}.`)
      onClose()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }
  // SaaS: the Free plan user limit (G16 / W15) leads to that app's plans.
  const upgrade = error?.details?.code === 'PLAN_USER_LIMIT' ? error.details.app || 'crm' : null

  return (
    <Modal isOpen onClose={() => !saving && onClose()} title="Invite a person" subtitle="They get an email with a link to join" icon={UserPlus} size="md">
      <form onSubmit={save} noValidate className="space-y-4">
        <Input label="Email" type="email" required value={form.email} onChange={(e) => set({ email: e.target.value })} placeholder="name@company.com" autoFocus />
        <PlaceFields form={form} set={set} roles={roles} departments={departments} />
        <Checkbox label="Add them right away" description="No invitation to accept; we email them how to sign in" checked={form.direct} onChange={(direct) => set({ direct, password: '' })} />
        {form.direct ? <PasswordInput label="First password (optional)" hint="Leave empty and we make one for them." autoComplete="new-password" value={form.password} onChange={(e) => set({ password: e.target.value })} /> : null}
        {error ? <Notice tone="error">{error.message || 'The invitation could not be sent.'}{upgrade ? <> <a href={`/billing?app=${upgrade}`} className="font-semibold underline">See plans</a></> : null}</Notice> : null}
        <Modal.Footer>
          <Button type="button" variant="secondary" rounded="pill" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" rounded="pill" loading={saving}>{form.direct ? 'Add person' : 'Send invitation'}</Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}

function EditModal({ user, users, roles, departments, canSetPassword, onClose, onSaved }) {
  const was = memberStatus(user)
  const ids = departmentIdsOf(user)
  const [form, setForm] = useState(() => {
    const code = String(user.roleCode || roleName(user)).toLowerCase()
    return {
      name: user.username || nameOf(user),
      email: user.email || '',
      role: user.roleId ? `id:${user.roleId}` : roleValue(roles.find((r) => String(r.code).toLowerCase() === code) || { code }),
      status: was,
      departmentIds: ids,
      primaryDepartmentId: user.primaryDepartmentId || ids[0] || null,
      newPassword: false,
      password: '',
      transferTo: '',
    }
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (patch) => { setError(''); setForm((f) => ({ ...f, ...patch })) }
  const suspending = form.status === 'suspended' && was !== 'suspended'

  const save = async (e) => {
    e.preventDefault()
    const name = form.name.trim()
    const password = form.password.trim()
    if (name.length < 3) return setError('The name needs at least 3 letters.')
    if (!form.email.trim()) return setError('Add an email address.')
    if (form.newPassword && password.length < 8) return setError('The password needs at least 8 characters.')
    if (suspending && !form.transferTo) return setError('Choose who takes over their open work first.')
    setSaving(true)
    try {
      await usersService.updateMembership({
        membershipId: user.membershipId,
        ...roleBody(form.role),
        status: form.status,
        email: form.email.trim().toLowerCase(),
        username: name,
        password: form.newPassword ? password : undefined,
        transferToUserId: suspending ? form.transferTo : undefined,
        departmentIds: form.departmentIds,
        primaryDepartmentId: form.primaryDepartmentId,
      })
      onSaved(`${nameOf(user)} is saved.`)
      onClose()
    } catch (err) {
      setError(err?.message || 'These changes could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal isOpen onClose={() => !saving && onClose()} title={`Edit ${nameOf(user)}`} icon={Pencil} size="md">
      <form onSubmit={save} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Username" value={form.name} onChange={(e) => set({ name: e.target.value })} />
          <Input label="Email" type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />
        </div>
        <PlaceFields form={form} set={set} roles={roles} departments={departments} />
        <Select label="Status" value={form.status} onChange={(status) => set({ status, transferTo: '' })} options={Object.entries(STATUS).filter(([key]) => key !== 'invited' || was === 'invited').map(([value, { label }]) => ({ value, label }))} allowEmpty={false} />
        {suspending ? <TransferUserSelect users={users} excludeUserId={user.id} value={form.transferTo} onChange={(transferTo) => set({ transferTo })} disabled={saving} /> : null}
        {canSetPassword ? <Checkbox label="Set a new password" description="They sign in with it from now on" checked={form.newPassword} onChange={(newPassword) => set({ newPassword, password: '' })} /> : null}
        {form.newPassword ? <PasswordInput label="New password" hint="At least 8 characters." autoComplete="new-password" value={form.password} onChange={(e) => set({ password: e.target.value })} /> : null}
        <Notice error={error} />
        <Modal.Footer>
          <Button type="button" variant="secondary" rounded="pill" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" rounded="pill" loading={saving}>Save changes</Button>
        </Modal.Footer>
      </form>
    </Modal>
  )
}

/** Suspend or remove someone: both first ask who takes over their open work. */
function LeaveModal({ kind, user, users, onClose, onDone }) {
  const [transferTo, setTransferTo] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const remove = kind === 'remove'
  const go = async () => {
    if (!transferTo) return setError('Choose who takes over their open work first.')
    setSaving(true)
    try {
      await onDone(transferTo)
      onClose()
    } catch (e) {
      setError(e?.message || 'That did not work. Please try again.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal isOpen onClose={() => !saving && onClose()} title={`${remove ? 'Remove' : 'Suspend'} ${nameOf(user)}?`} icon={remove ? Trash2 : ShieldBan} size="md">
      <div className="space-y-4">
        <p className="text-sm text-ink-2">{remove ? 'They lose access to this organization. Their own account stays.' : 'They cannot sign in to your apps until you make them active again.'}</p>
        <TransferUserSelect users={users} excludeUserId={user.id} value={transferTo} onChange={(id) => { setTransferTo(id); setError('') }} disabled={saving} />
        <Notice error={error} />
      </div>
      <Modal.Footer>
        <Button variant="secondary" rounded="pill" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="danger" rounded="pill" onClick={go} loading={saving}>{remove ? 'Remove person' : 'Suspend person'}</Button>
      </Modal.Footer>
    </Modal>
  )
}

export default function UsersPage() {
  const [users, setUsers] = useState(null)
  const [error, setError] = useState(null)
  const [roles, setRoles] = useState(DEFAULT_ROLES)
  const [departments, setDepartments] = useState([])
  const [canManage, setCanManage] = useState(false)
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState('all')
  const [modal, setModal] = useState(null)
  const [note, say] = useSaid()

  const load = useCallback(async () => {
    try {
      setUsers(listOf(await usersService.list({ page: 1, pageSize: 250, sort: 'updatedAt:desc' })))
      setError(null)
    } catch (e) {
      if (signedOut(e)) return
      setUsers((u) => u || [])
      setError(e)
    }
  }, [])

  useEffect(() => {
    setCanManage(isOrganizationAdmin())
    load()
    departmentsService.list().then((list) => setDepartments((list || []).filter((d) => d.isActive !== false).map((d) => ({ id: d.id, name: d.name || '' })))).catch(() => {})
    // The Dashboard's "Add a user" lands here with the invitation open, once the roles are known.
    const invite = new URLSearchParams(window.location.search).has('invite')
    rolesService.listForOrg()
      .then((list) => { if (list.length) setRoles(list) })
      .catch((e) => signedOut(e))
      .finally(() => {
        if (!invite) return
        setModal({ kind: 'invite' })
        window.history.replaceState(null, '', '/users')
      })
  }, [load])

  const all = useMemo(() => users || [], [users])
  const counts = useMemo(() => all.reduce((n, u) => ({ ...n, [memberStatus(u)]: n[memberStatus(u)] + 1 }), { active: 0, invited: 0, suspended: 0 }), [all])
  const share = (n) => (all.length ? (n / all.length) * 100 : 0)
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return all.filter((u) => (tab === 'all' || memberStatus(u) === tab) && (!q || `${nameOf(u)} ${u.username || ''} ${u.email || ''} ${roleName(u)}`.toLowerCase().includes(q)))
  }, [all, tab, search])

  const changeStatus = async (user, status, transferToUserId) => {
    await usersService.updateMembership({ membershipId: user.membershipId, roleId: user.roleId ?? undefined, roleCode: String(user.roleCode || roleName(user)).toLowerCase(), status, transferToUserId })
    say(`${nameOf(user)} is ${status === 'active' ? 'active again' : 'suspended'}.`)
    await load()
  }
  const remove = async (user, transferToUserId) => {
    await usersService.removeMembership({ membershipId: user.membershipId, transferToUserId })
    say(`${nameOf(user)} is removed.`)
    await load()
  }

  const date = (key) => ({ sortValue: (u) => (u[key] ? new Date(u[key]).getTime() : 0), render: (_, u) => <TextCell>{u[key] ? formatTableDate(u[key]) : '–'}</TextCell> })
  const columns = [
    { key: 'name', label: 'Person', width: 300, minWidth: 220, fixed: true, sortValue: (u) => nameOf(u).toLowerCase(), render: (_, u) => <NameCell title={nameOf(u)} subtitle={u.email} /> },
    { key: 'role', label: 'Role', width: 150, sortValue: roleName, render: (_, u) => <TextCell>{roleName(u)}</TextCell> },
    { key: 'departments', label: 'Departments', width: 220, sortValue: (u) => departmentNames(u, departments), render: (_, u) => <TextCell>{departmentNames(u, departments) || 'None'}</TextCell> },
    { key: 'status', label: 'Status', width: 130, sortValue: memberStatus, render: (_, u) => <Status tone={STATUS[memberStatus(u)].tone}>{STATUS[memberStatus(u)].label}</Status> },
    { key: 'createdAt', label: 'Added', width: 140, ...date('createdAt') },
    { key: 'updatedAt', label: 'Last changed', width: 140, hidden: true, ...date('updatedAt') },
    menuColumn((u) => {
      const suspended = memberStatus(u) === 'suspended'
      return [
        { label: 'Edit', icon: Pencil, onClick: () => setModal({ kind: 'edit', user: u }) },
        u.email && { label: 'Send an email', icon: Mail, onClick: () => { window.location.href = `mailto:${u.email}` } },
        u.email && { label: 'Copy email', icon: Copy, onClick: () => navigator.clipboard.writeText(u.email).then(() => say('Email copied.')).catch(say) },
        suspended
          ? { label: 'Make active again', icon: ShieldCheck, onClick: () => changeStatus(u, 'active').catch(say) }
          : { label: 'Suspend', icon: ShieldBan, onClick: () => setModal({ kind: 'suspend', user: u }) },
        canManage && { label: 'Remove', icon: Trash2, danger: true, onClick: () => setModal({ kind: 'remove', user: u }) },
      ]
    }, nameOf),
  ]
  const close = () => setModal(null)
  const saved = (text) => { say(text); load() }

  return (
    <Page title="Users" subtitle="Everyone who can sign in, and what they can do" breadcrumb={[{ label: 'Users', href: '/users' }]}>
      <KpiRow loading={!users} items={[
        { title: 'People', value: all.length, subtitle: 'In this organization', onClick: () => setTab('all') },
        { title: 'Active', value: counts.active, subtitle: 'Can sign in', progress: share(counts.active), onClick: () => setTab('active') },
        { title: 'Invited', value: counts.invited, subtitle: counts.invited ? 'Not joined yet' : 'Nobody waiting', progress: share(counts.invited), onClick: () => setTab('invited') },
        { title: 'Suspended', value: counts.suspended, subtitle: counts.suspended ? 'Cannot sign in' : 'Nobody', progress: share(counts.suspended), onClick: () => setTab('suspended') },
      ]} />
      {error ? <Notice error={error} /> : null}
      <ListTable
        id="accounts.users.v2"
        columns={columns}
        rows={rows}
        loading={!users}
        onRowClick={(user) => setModal({ kind: 'edit', user })}
        toolbar={{
          tabs: [{ key: 'all', label: 'Everyone', badge: String(all.length) }, ...Object.entries(STATUS).map(([key, { label }]) => ({ key, label, badge: String(counts[key]) }))],
          activeTab: tab,
          onTabChange: setTab,
          showSearch: true,
          searchQuery: search,
          onSearchChange: setSearch,
          searchPlaceholder: 'Search people',
          showAdd: true,
          onAddClick: () => setModal({ kind: 'invite' }),
          addTitle: 'Invite a person',
        }}
        empty={search || tab !== 'all'
          ? <EmptyState icon={Users} title="Nobody found" description="Try another search or tab." />
          : <EmptyState icon={Users} title="Nobody here yet" description="Invite the people you work with." action={<Button rounded="pill" onClick={() => setModal({ kind: 'invite' })}>Invite a person</Button>} />}
      />
      {modal?.kind === 'invite' ? <InviteModal roles={roles} departments={departments} onClose={close} onSaved={saved} /> : null}
      {modal?.kind === 'edit' ? <EditModal key={modal.user.id} user={modal.user} users={all} roles={roles} departments={departments} canSetPassword={canManage} onClose={close} onSaved={saved} /> : null}
      {modal?.kind === 'suspend' || modal?.kind === 'remove' ? (
        <LeaveModal kind={modal.kind} user={modal.user} users={all} onClose={close} onDone={(to) => (modal.kind === 'remove' ? remove(modal.user, to) : changeStatus(modal.user, 'suspended', to))} />
      ) : null}
      {note}
    </Page>
  )
}
