'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Shield } from 'lucide-react'
import { EmptyState, ListTable, NameCell, TextCell } from '@webfudge/ui'
import { CardLink, KpiRow, Notice, Page, Status, signedOut } from '../../components/shared'
import { organizationService } from '../../lib/api'
import { appLevel } from '../../lib/constants/rbacMatrix'

const APPS = [{ key: 'crm', label: 'Fudge Grow' }, { key: 'pm', label: 'Fudge Work' }]
const canOpen = (role, app) => appLevel(role.permissions?.[app]).rank > 0

export default function AppAccessPage() {
  const router = useRouter()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')

  const load = useCallback(async () => {
    try {
      const json = await organizationService.getAppAccess()
      const bundle = json?.data ?? json
      setData({ apps: bundle?.apps || {}, roles: Array.isArray(bundle?.roleAccess) ? bundle.roleAccess : [] })
    } catch (e) {
      if (signedOut(e)) return
      setData({ apps: {}, roles: [] })
      setError(e)
    }
  }, [])
  useEffect(() => { load() }, [load])

  const roles = useMemo(() => data?.roles || [], [data])
  const rows = useMemo(() => roles.filter((r) => String(r.name || '').toLowerCase().includes(search.trim().toLowerCase())), [roles, search])
  const columns = [
    { key: 'name', label: 'Role', width: 380, minWidth: 220, fixed: true, render: (_, r) => <NameCell title={r.name} subtitle={r.description} wide /> },
    ...APPS.map(({ key, label }) => ({ key, label, width: 180, sortValue: (r) => appLevel(r.permissions?.[key]).rank, render: (_, r) => <TextCell>{appLevel(r.permissions?.[key]).label}</TextCell> })),
    { key: 'type', label: 'Made by', width: 150, sortValue: (r) => (r.isSystem ? 1 : 0), render: (_, r) => (r.isSystem ? <Status>Built in</Status> : <Status tone="green">Your team</Status>) },
  ]

  return (
    <Page title="App access" subtitle="Which roles can open which app" breadcrumb={[{ label: 'App access', href: '/app-access' }]}>
      {error ? <Notice error={error} /> : null}
      {data && !error ? (
        <KpiRow items={APPS.map(({ key, label }) => {
          const n = roles.filter((r) => canOpen(r, key)).length
          return { title: label, value: data.apps[key]?.enabled === false ? 'Off' : 'On', subtitle: `${n} of ${roles.length} roles can open it`, progress: roles.length ? (n / roles.length) * 100 : 0 }
        })} />
      ) : null}
      <ListTable
        id="accounts.appAccess.v2"
        columns={columns}
        rows={rows}
        loading={!data}
        onRowClick={() => router.push('/roles')}
        summary={<CardLink href="/roles">Change this in Roles & permissions</CardLink>}
        toolbar={{ showSearch: true, searchQuery: search, onSearchChange: setSearch, searchPlaceholder: 'Search roles' }}
        empty={<EmptyState icon={Shield} title="No roles found" description="Roles of your organization show up here." />}
      />
    </Page>
  )
}
