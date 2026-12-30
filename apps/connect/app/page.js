'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@webfudge/auth'
import { Card, KPICard, FudgeAssistantPage, HomeModeToggle, useHomeMode } from '@webfudge/ui'
import { ChevronRight, FileText, Inbox, Megaphone, Radio, Workflow } from 'lucide-react'
import { KpiRow, Page } from '../components/shared'
import { inboxApi } from '../lib/api'
import { connectCan } from '../lib/roles'
import { useConnectRole } from '../lib/useConnectRole'

const STEPS = [
  { href: '/settings/channels', icon: Radio, area: 'settings', title: 'Connect a channel', text: 'Add your WhatsApp number so customer messages arrive here.' },
  { href: '/inbox', icon: Inbox, area: 'inbox', title: 'Open the shared inbox', text: 'Reply, assign and resolve chats with your team.' },
  { href: '/templates', icon: FileText, area: 'templates', title: 'Create a message template', text: 'Get messages approved to send outside the 24-hour window.' },
  { href: '/campaigns', icon: Megaphone, area: 'campaigns', title: 'Send a broadcast', text: 'Reach a Grow audience that has opted in.' },
  { href: '/flows', icon: Workflow, area: 'templates', title: 'Build a chatbot flow', text: 'Answer common questions and hand over to a person.' },
]

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

export default function HomePage() {
  const { user } = useAuth()
  const { role } = useConnectRole()
  const { mode, setMode, available: aiAvailable } = useHomeMode()
  const [counts, setCounts] = useState(null)
  useEffect(() => { inboxApi.counts().then((r) => setCounts(r.data)).catch(() => {}) }, [])
  const name = user?.firstName || user?.username
  const value = (v) => (v ?? '–')
  const router = useRouter()
  const open = () => router.push('/inbox')

  const toggle = <HomeModeToggle mode={mode} onChange={setMode} available={aiAvailable} />
  if (mode === 'ai') {
    return (
      <Page title={name ? `${greeting()}, ${name}` : greeting()} subtitle="Ask Fudge Nexa about your work." actions={toggle}>
        <FudgeAssistantPage app="connect" />
      </Page>
    )
  }

  return (
    <Page title={name ? `${greeting()}, ${name}` : greeting()} subtitle="What needs your attention in Fudge Connect." actions={toggle}>
      <KpiRow>
        <KPICard onClick={open} title="Open conversations" value={value(counts?.all?.conversations)} subtitle={`${counts?.all?.unread ?? 0} unread`} />
        <KPICard onClick={open} title="Assigned to you" value={value(counts?.mine?.conversations)} subtitle={`${counts?.mine?.unread ?? 0} unread`} />
        <KPICard onClick={open} title="Unassigned" value={value(counts?.unassigned?.conversations)} subtitle="Waiting for an owner" />
        <KPICard onClick={open} title="Past SLA" value={value(counts?.breached)} subtitle="Reply these first" />
      </KpiRow>
      <Card title="Get set up" subtitle="Each step opens the screen where you do it.">
        <ul className="divide-y divide-line">
          {STEPS.filter((s) => connectCan(role, s.area)).map((s) => (
            <li key={s.href}>
              <Link href={s.href} className="flex items-center gap-4 rounded-ctl px-2 py-3.5 hover:bg-canvas">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent"><s.icon className="h-5 w-5" aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">{s.title}</span>
                  <span className="block text-xs text-ink-2">{s.text}</span>
                </span>
                <ChevronRight className="h-4 w-4 text-ink-3" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </Page>
  )
}
