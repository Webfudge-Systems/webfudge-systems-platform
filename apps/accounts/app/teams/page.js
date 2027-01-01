'use client'

import { Building2 } from 'lucide-react'
import Link from 'next/link'
import { Button, Card, EmptyState } from '@webfudge/ui'
import { Page } from '../../components/shared'

export default function TeamsPage() {
  return (
    <Page title="Teams" subtitle="Small groups inside your departments" breadcrumb={[{ label: 'Teams', href: '/teams' }]}>
      <Card><EmptyState icon={Building2} title="Teams are coming soon" description="Until then, group people with departments." action={<Button as={Link} href="/departments" rounded="pill">Open departments</Button>} /></Card>
    </Page>
  )
}
