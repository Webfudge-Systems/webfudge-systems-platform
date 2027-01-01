'use client'

import { useCallback } from 'react'
import { AiApprovalQueue, ListSkeleton } from '@webfudge/ui'
import { useHub } from '../../components/saas/HubShell'
import { Notice, Page } from '../../components/shared'
import { api, IS_SAAS } from '../../lib/saas'

/** Fudge Nexa approval queue (P5): outbound messages the AI drafted, waiting for a person. SaaS only. */
export default function AiApprovalsPage() {
  const { currentOrg: org, error } = useHub()
  const request = useCallback((path, opts = {}) => api(path, { ...opts, orgId: org?.id }), [org?.id])

  return (
    <Page title="AI approvals" subtitle="Check what Fudge Nexa wrote before anything is sent" breadcrumb={[{ label: 'AI approvals', href: '/ai-approvals' }]}>
      {!IS_SAAS ? <Notice>Fudge Nexa is part of Fudge OS SaaS.</Notice>
        : org ? <AiApprovalQueue key={org.id} request={request} />
          : error ? <Notice error={error} /> : <ListSkeleton card />}
    </Page>
  )
}
