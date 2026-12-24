'use client'

import { Badge, Button, Card } from '@webfudge/ui'
import { getAppUrl } from '@webfudge/utils'
import { ADS_ROLES, ROLE_HELP, ROLE_LABEL } from '../../../lib/roles'
import { useAdsRole } from '../../../lib/useAdsRole'

export default function TeamPage() {
  const { role } = useAdsRole()
  return (
    <Card title="Team and roles" subtitle="Roles come from your workspace roles. Change a person's role in Accounts.">
      <ul className="divide-y divide-line">
        {ADS_ROLES.map((r) => (
          <li key={r} className="flex items-center gap-4 py-3">
            <Badge variant={r === role ? 'success' : 'default'}>{ROLE_LABEL[r]}</Badge>
            <span className="text-sm text-ink-2">{ROLE_HELP[r]}</span>
            {r === role && <span className="ml-auto text-xs text-ink-2">Your role</span>}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-ink-2">Anyone in the workspace who has no Manager or Admin role is a Viewer.</p>
      <div className="mt-4"><Button as="a" href={`${getAppUrl('accounts')}/users`} variant="secondary" rounded="pill">Manage people</Button></div>
    </Card>
  )
}
