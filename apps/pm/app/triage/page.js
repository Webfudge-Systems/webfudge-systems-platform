'use client'

import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { Card, EmptyState, IS_SAAS_PLATFORM, TabsWithActions } from '@webfudge/ui'
import PMPageHeader from '../../components/PMPageHeader'
import InboxTab from '../../components/triage/InboxTab'
import MeetingTab from '../../components/triage/MeetingTab'

/**
 * Smart triage + meeting → tasks (W20).
 *  - Inbox: open tasks without an owner (team, client portal, meetings). Fudge Nexa suggests priority,
 *    assignee (skills + W6 workload), list and due date; accept one by one or all, edit first if needed.
 *  - From a meeting: paste notes or a transcript, review the action items, create the tasks.
 */
export default function SmartTriagePage() {
  const [tab, setTab] = useState('inbox')
  const [seenMeeting, setSeenMeeting] = useState(false)
  const [language, setLanguage] = useState('en')
  const [waiting, setWaiting] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)

  return (
    <div className="space-y-4 p-4 md:p-6">
      <PMPageHeader title="Smart triage" subtitle="Give new work an owner, a priority and a date" showBack={false} hideBreadcrumb />
      {IS_SAAS_PLATFORM ? (
        <>
          <TabsWithActions
            variant="pill"
            pillTrack="hug"
            tabs={[
              { id: 'inbox', label: 'Unassigned tasks', badge: waiting || null },
              { id: 'meeting', label: 'From a meeting' },
            ]}
            activeTab={tab}
            onTabChange={(t) => {
              setTab(t)
              if (t === 'meeting') setSeenMeeting(true)
            }}
            aria-label="Smart triage views"
          />
          {/* Both stay mounted: suggestions cost credits, so switching tabs must not lose them. */}
          <div hidden={tab !== 'inbox'}>
            <InboxTab language={language} onLanguage={setLanguage} reloadKey={reloadKey} onCount={setWaiting} />
          </div>
          {seenMeeting ? (
            <div hidden={tab !== 'meeting'}>
              <MeetingTab language={language} onLanguage={setLanguage} onCreated={() => setReloadKey((n) => n + 1)} />
            </div>
          ) : null}
        </>
      ) : (
        <Card className="rounded-card shadow-card">
          <EmptyState icon={Sparkles} title="Smart triage is part of Fudge Nexa in the SaaS edition." />
        </Card>
      )}
    </div>
  )
}
