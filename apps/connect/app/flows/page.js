'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button, Card, EmptyState, KPICard } from '@webfudge/ui'
import { AccessNote, DataTable, KpiRow, NameCell, Notice, Page, StatusBadge } from '../../components/shared'
import { useRouter } from 'next/navigation'
import { Plus, Bot } from 'lucide-react'
import { useConnectRole } from '../../lib/useConnectRole'
import { connectCan } from '../../lib/roles'
import { listFlows, createFlow, flowTemplates } from '../../lib/flowsApi'

const STATUS = { draft: ['Draft', 'default'], active: ['Live', 'success'], paused: ['Paused', 'warning'] }
const TRIGGER = { keyword: 'Keyword', first_message: 'First message', outside_hours: 'Outside business hours', ad_click: 'Ad click' }

export default function FlowsPage() {
  const { role } = useConnectRole()
  const router = useRouter()
  const [data, setData] = useState(null)
  const [templates, setTemplates] = useState([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => listFlows().then(setData).catch((e) => setErr(e.message)), [])
  useEffect(() => {
    if (!role || !connectCan(role, 'templates')) return
    load()
    flowTemplates().then(setTemplates).catch(() => {})
  }, [role, load])

  if (role && !connectCan(role, 'templates')) return <AccessNote title="Chatbot flows">Only managers and admins can build chatbot flows.</AccessNote>

  const start = async (template) => {
    setBusy(true); setErr('')
    try { const f = await createFlow(template ? { template } : { name: 'New flow' }); router.push(`/flows/${f.id}`) } catch (e) { setErr(e.message); setBusy(false) }
  }
  const plan = data?.plan

  const flows = data?.flows || []
  const sum = (k) => flows.reduce((n, x) => n + (x.sessions?.[k] || 0), 0)
  const columns = [
    { key: 'name', title: 'Flow', render: (v, x) => <NameCell title={v} subtitle={`Starts on: ${TRIGGER[x.triggerType]}`} /> },
    { key: 'status', title: 'Status', render: (v) => <StatusBadge map={STATUS} status={v} /> },
    { key: 'total', title: 'Chats', render: (_, x) => x.sessions.total },
    { key: 'running', title: 'Running', render: (_, x) => x.sessions.running },
    { key: 'completed', title: 'Done', render: (_, x) => x.sessions.completed },
    { key: 'handoff', title: 'Handed over', render: (_, x) => x.sessions.handoff },
  ]

  return (
    <Page
      breadcrumb={[{ label: 'Automation' }, { label: 'Chatbot flows' }]} title="Chatbot flows"
      subtitle="Build a bot that answers, qualifies leads and hands over to your team. No code."
      actions={<Button rounded="pill" disabled={busy} onClick={() => start(null)}><Plus className="mr-2 h-4 w-4" />Blank flow</Button>}
    >
      <Notice tone="error">{err}</Notice>
      <KpiRow>
        <KPICard title="Live flows" value={flows.filter((x) => x.status === 'active').length} subtitle={plan ? `${plan.used} of ${plan.limit} on your plan` : 'On your plan'} />
        <KPICard title="Chats handled" value={sum('total')} subtitle="All flows" />
        <KPICard title="Running now" value={sum('running')} subtitle="In progress" />
        <KPICard title="Handed over" value={sum('handoff')} subtitle="To your team" />
      </KpiRow>
      {templates.length > 0 && (
        <Card title="Start from a template">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {templates.map((t) => (
              <button key={t.key} type="button" disabled={busy} onClick={() => start(t.key)} className="flex flex-col items-start rounded-card bg-canvas p-4 text-left transition-colors hover:bg-canvas-2 disabled:opacity-60">
                <Bot className="mb-2 h-5 w-5 text-accent" />
                <span className="block text-sm font-semibold text-ink">{t.name}</span>
                <span className="mt-0.5 block text-xs text-ink-2">{t.description}</span>
              </button>
            ))}
          </div>
        </Card>
      )}
      <DataTable
        columns={columns}
        rows={flows}
        loading={!data && !err}
        onRowClick={(x) => router.push(`/flows/${x.id}`)}
        empty={<EmptyState title="No flows yet" description="Pick a template above or start with a blank flow." />}
      />
    </Page>
  )
}
