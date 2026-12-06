'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus, Bot } from 'lucide-react'
import { useConnectRole } from '../../lib/useConnectRole'
import { connectCan } from '../../lib/roles'
import { listFlows, createFlow, flowTemplates } from '../../lib/flowsApi'

const STATUS = { draft: 'Draft', active: 'Live', paused: 'Paused' }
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

  if (role && !connectCan(role, 'templates')) return <main className="p-6"><h1 className="text-lg font-semibold">Chatbot flows</h1><p className="mt-2 text-sm text-gray-600 dark:text-neutral-400">Only managers and admins can build chatbot flows.</p></main>

  const start = async (template) => {
    setBusy(true); setErr('')
    try { const f = await createFlow(template ? { template } : { name: 'New flow' }); router.push(`/flows/${f.id}`) } catch (e) { setErr(e.message); setBusy(false) }
  }
  const plan = data?.plan

  return (
    <main className="mx-auto max-w-5xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Chatbot flows</h1>
          <p className="text-sm text-gray-600 dark:text-neutral-400">Build a bot that answers, qualifies leads and hands over to your team. No code.</p>
        </div>
        <button disabled={busy} onClick={() => start(null)} className="flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"><Plus className="h-4 w-4" /> Blank flow</button>
      </div>
      {plan && <p className="mt-3 text-xs text-gray-500 dark:text-neutral-400" role="status">{plan.used} of {plan.limit} live flows used on your plan.</p>}
      {err && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{err}</p>}

      <h2 className="mt-6 text-sm font-semibold">Start from a template</h2>
      <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {templates.map((t) => (
          <button key={t.key} disabled={busy} onClick={() => start(t.key)} className="rounded-xl border border-gray-200 p-3 text-left hover:border-orange-400 disabled:opacity-60 dark:border-neutral-800">
            <Bot className="mb-1 h-5 w-5 text-orange-500" />
            <div className="text-sm font-semibold">{t.name}</div>
            <div className="mt-0.5 text-xs text-gray-600 dark:text-neutral-400">{t.description}</div>
          </button>
        ))}
      </div>

      <h2 className="mt-8 text-sm font-semibold">Your flows</h2>
      {data && !data.flows.length && <p className="mt-2 text-sm text-gray-500">No flows yet. Pick a template above.</p>}
      <ul className="mt-2 divide-y divide-gray-200 rounded-xl border border-gray-200 dark:divide-neutral-800 dark:border-neutral-800">
        {(data?.flows || []).map((f) => (
          <li key={f.id}>
            <Link href={`/flows/${f.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-neutral-900">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{f.name}</div>
                <div className="text-xs text-gray-500 dark:text-neutral-400">Starts on: {TRIGGER[f.triggerType]}</div>
              </div>
              <div className="text-xs text-gray-600 dark:text-neutral-300" title="Chats handled by this flow">{f.sessions.total} chats · {f.sessions.running} running · {f.sessions.completed} done · {f.sessions.handoff} handed over</div>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${f.status === 'active' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-gray-100 text-gray-700 dark:bg-neutral-800 dark:text-neutral-300'}`}>{STATUS[f.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
