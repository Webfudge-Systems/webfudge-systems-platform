'use client'

import { Button, Card } from '@webfudge/ui'
import { useAuth } from '@webfudge/auth'
import { Status } from '../shared'
import { appName } from '../../lib/saas'
import { OrgBadge, useHub } from './HubShell'

/** The organizations someone belongs to, with a way to switch; on Home and Profile. */
export default function OrganizationsCard({ subtitle, actions }) {
  const { orgs, currentOrg } = useHub()
  const { switchOrg } = useAuth()
  if (!orgs?.length) return null
  return (
    <Card title="Your organizations" subtitle={subtitle} actions={actions}>
      <ul className="divide-y divide-line">
        {orgs.map((o) => (
          <li key={o.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <OrgBadge org={o} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{o.name}</p>
              <p className="truncate text-xs text-ink-2"><span className="capitalize">{o.role}</span> · {o.apps.length ? o.apps.map((a) => appName(a.slug, a.name)).join(', ') : 'No apps yet'}</p>
            </div>
            {o.id === currentOrg?.id
              ? <Status tone="green">Current</Status>
              : <Button size="sm" variant="ghost" rounded="pill" onClick={() => { if (switchOrg(o.id)) window.location.reload() }}>Switch</Button>}
          </li>
        ))}
      </ul>
    </Card>
  )
}
