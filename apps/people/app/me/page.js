'use client'

import Profile from '../../components/Profile'
import { Card } from '@webfudge/ui'
import { EmptyState, Page, screen } from '../../components/shared'
import { useViewer } from '../../lib/viewer'

function Me() {
  const { me } = useViewer()
  if (!me.employeeId) return <Page title="My profile"><Card><EmptyState title="No employee record yet" description="Ask HR to add you to Fudge People." /></Card></Page>
  return <Profile id={me.employeeId} />
}

export default screen('self', 'My profile', Me)
