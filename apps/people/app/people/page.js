'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button, SelectField, TabsWithActions } from '@webfudge/ui'
import { Plus, Users } from 'lucide-react'
import EmployeeForm from '../../components/EmployeeForm'
import ImportTeam from '../../components/ImportTeam'
import { DataTable, EmptyState, Notice, Page, PersonCell, StatusBadge, screen } from '../../components/shared'
import { peopleApi } from '../../lib/api'
import { EMPLOYEE_STATUS } from '../../lib/constants'
import { longDate } from '../../lib/format'
import { useLoad } from '../../lib/useLoad'
import { useViewer } from '../../lib/viewer'

function Directory() {
  const router = useRouter()
  const { can } = useViewer()
  const hr = can('hr')
  const [tab, setTab] = useState('current')
  const [search, setSearch] = useState('')
  const [department, setDepartment] = useState('')
  const [adding, setAdding] = useState(false)
  const { data, error, loading, reload } = useLoad(() => peopleApi.employees.list(hr ? { status: 'all' } : {}), [hr])
  const importable = useLoad(() => (hr ? peopleApi.employees.importable() : Promise.resolve([])), [hr])
  const all = data || []
  const inTab = (e, t) => (t === 'current' ? e.status !== 'exited' : e.status === t)
  const departments = useMemo(() => [...new Map(all.filter((e) => e.department).map((e) => [e.department.id, e.department.name]))].sort((a, b) => a[1].localeCompare(b[1])), [all])
  const term = search.trim().toLowerCase()
  const rows = all.filter((e) => inTab(e, tab) && (!department || String(e.department?.id) === department) && (!term || [e.name, e.code, e.designation, e.workEmail, ...(e.skills || [])].some((x) => String(x || '').toLowerCase().includes(term))))

  const columns = [
    { key: 'name', title: 'Name', render: (_, e) => <PersonCell person={e} subtitle={e.workEmail} /> },
    { key: 'code', title: 'Code' },
    { key: 'designation', title: 'Job title', render: (v) => v || '–' },
    { key: 'department', title: 'Department', render: (d) => d?.name || '–' },
    { key: 'manager', title: 'Reports to', render: (m) => m?.name || '–' },
    { key: 'joinedOn', title: 'Joined', render: longDate },
    { key: 'status', title: 'Status', render: (s) => <StatusBadge status={s} map={EMPLOYEE_STATUS} /> },
  ]
  const tabs = [['current', 'Current'], ...(hr ? [['onboarding', 'Joining'], ['notice', 'On notice'], ['exited', 'Left']] : [])]

  return (
    <Page title="Directory" subtitle="Everyone in your organization." breadcrumb={[{ label: 'People' }, { label: 'Directory' }]} actions={hr ? <Button rounded="pill" onClick={() => setAdding(true)}><Plus className="mr-2 h-4 w-4" />Add employee</Button> : null}>
      <Notice error={error} />
      {importable.data?.length ? <ImportTeam count={importable.data.length} onDone={() => { reload(); importable.reload() }} /> : null}
      <TabsWithActions variant="pill" tabs={tabs.map(([key, label]) => ({ key, label, badge: all.filter((e) => inTab(e, key)).length }))} activeTab={tab} onTabChange={setTab} showSearch searchQuery={search} onSearchChange={setSearch} searchPlaceholder="Name, title or skill" />
      {departments.length > 1 ? <div className="w-full sm:w-64"><SelectField aria-label="Department" value={department} onChange={(e) => setDepartment(e.target.value)}><option value="">All departments</option>{departments.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</SelectField></div> : null}
      <DataTable columns={columns} rows={data ? rows : null} loading={loading} onRowClick={(e) => router.push(`/people/${e.id}`)} empty={<EmptyState icon={Users} title={all.length ? 'Nobody matches' : 'No employees yet'} description={all.length ? 'Try another tab or search.' : 'Add your team to start tracking leave, attendance and pay.'} />} />
      <EmployeeForm open={adding ? {} : false} onClose={() => setAdding(false)} onDone={(e) => { setAdding(false); router.push(`/people/${e.id}`) }} />
    </Page>
  )
}

export default screen('directory', 'Directory', Directory)
