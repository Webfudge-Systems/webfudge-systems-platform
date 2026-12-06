'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ChevronLeft, Save, Rocket, Pause, Plus } from 'lucide-react'
import { useConnectRole } from '../../../lib/useConnectRole'
import { connectCan } from '../../../lib/roles'
import { getFlow, saveFlow, publishFlow, unpublishFlow, flowFields, flowAgents } from '../../../lib/flowsApi'
import FlowCanvas from '../../../components/flows/FlowCanvas'
import NodeConfig, { TriggerConfig } from '../../../components/flows/NodeConfig'
import TestChat from '../../../components/flows/TestChat'
import { ADDABLE, NODE_META, defaultConfig, uid } from '../../../components/flows/nodeMeta'

export default function FlowEditor() {
  const { id } = useParams()
  const { role } = useConnectRole()
  const [flow, setFlow] = useState(null)
  const [graph, setGraph] = useState({ nodes: [], edges: [] })
  const [selected, setSelected] = useState(null)
  const [connecting, setConnecting] = useState(null)
  const [problems, setProblems] = useState([])
  const [fields, setFields] = useState(null)
  const [agents, setAgents] = useState([])
  const [msg, setMsg] = useState({ type: '', text: '' })
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState('test')
  const ok = role && connectCan(role, 'templates')

  const apply = useCallback((f) => { setFlow(f); setGraph(f.draftGraph || { nodes: [], edges: [] }); setProblems(f.problems || []); setDirty(false) }, [])
  useEffect(() => {
    if (!ok) return
    getFlow(id).then(apply).catch((e) => setMsg({ type: 'error', text: e.message }))
    flowFields().then(setFields).catch(() => {})
    flowAgents().then(setAgents).catch(() => {})
  }, [ok, id, apply])
  useEffect(() => { // warn before leaving with unsaved changes
    const h = (e) => { if (dirty) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const edit = (fn) => { setGraph((g) => fn(g)); setDirty(true) }
  const node = useMemo(() => graph.nodes.find((n) => n.id === selected), [graph, selected])
  const say = (type, text) => setMsg({ type, text })

  const addNode = (type) => {
    const nid = uid(type.slice(0, 3))
    const maxY = Math.max(0, ...graph.nodes.map((n) => n.position?.y || 0))
    edit((g) => ({ ...g, nodes: [...g.nodes, { id: nid, type, position: { x: 40 + (g.nodes.length % 3) * 40, y: maxY + 130 }, config: defaultConfig(type) }] }))
    setSelected(nid)
  }
  const removeNode = (nid) => { edit((g) => ({ nodes: g.nodes.filter((n) => n.id !== nid), edges: g.edges.filter((e) => e.source !== nid && e.target !== nid) })); setSelected(null) }
  const connect = (target) => {
    if (!connecting || connecting.source === target) { setConnecting(null); return }
    edit((g) => ({ ...g, edges: [...g.edges.filter((e) => !(e.source === connecting.source && (e.sourceHandle || 'out') === connecting.handle)), { id: uid('e'), source: connecting.source, sourceHandle: connecting.handle, target }] }))
    setConnecting(null)
  }
  const setConfig = (config) => edit((g) => {
    const nodes = g.nodes.map((n) => (n.id === selected ? { ...n, config } : n))
    // drop connections whose handle no longer exists (removed option / branch)
    const live = new Set()
    for (const n of nodes) { (n.config?.options || []).forEach((o) => live.add(`${n.id}:${o.id}`)); (n.config?.branches || []).forEach((b) => live.add(`${n.id}:${b.id}`)) }
    const edges = g.edges.filter((e) => { const n = nodes.find((x) => x.id === e.source); const h = e.sourceHandle || 'out'; return !(['buttons', 'condition'].includes(n?.type) && h !== 'else' && !live.has(`${e.source}:${h}`)) })
    return { nodes, edges }
  })

  const save = async () => {
    setBusy(true)
    try { const f = await saveFlow(id, { name: flow.name, triggerType: flow.triggerType, triggerConfig: flow.triggerConfig, draftGraph: graph, settings: flow.settings }); apply(f); say('ok', 'Saved') } catch (e) { say('error', e.message) } finally { setBusy(false) }
  }
  const publish = async () => {
    setBusy(true)
    try { await saveFlow(id, { name: flow.name, triggerType: flow.triggerType, triggerConfig: flow.triggerConfig, draftGraph: graph, settings: flow.settings }); apply(await publishFlow(id)); say('ok', 'Published. New chats use this version; chats already running finish on the old one.') }
    catch (e) { if (e.details?.problems) setProblems(e.details.problems); say('error', e.details?.problems?.length ? `Fix ${e.details.problems.length} problem(s) before publishing.` : e.message) } finally { setBusy(false) }
  }
  const unpublish = async () => { setBusy(true); try { apply(await unpublishFlow(id)); say('ok', 'Paused. Running chats were stopped.') } catch (e) { say('error', e.message) } finally { setBusy(false) } }
  const patchFlow = (p) => { setFlow((f) => ({ ...f, ...p })); setDirty(true) }

  if (role && !ok) return <main className="p-6"><p className="text-sm">Only managers and admins can build chatbot flows.</p></main>
  if (!flow) return <main className="p-6 text-sm text-gray-500">{msg.text || 'Loading…'}</main>
  const live = flow.status === 'active'
  const sess = flow.sessions || {}

  return (
    <main className="flex h-[calc(100vh-1px)] flex-col p-4">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Link href="/flows" className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800" aria-label="Back to flows"><ChevronLeft className="h-5 w-5" /></Link>
        <input aria-label="Flow name" className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-lg font-semibold hover:border-gray-300 focus:border-gray-300 dark:hover:border-neutral-700" value={flow.name} onChange={(e) => patchFlow({ name: e.target.value })} />
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${live ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-gray-100 text-gray-700 dark:bg-neutral-800 dark:text-neutral-300'}`}>{live ? `Live · v${flow.publishedVersion}` : flow.status === 'paused' ? 'Paused' : 'Draft'}</span>
        <span className="text-xs text-gray-500 dark:text-neutral-400">{sess.total || 0} chats · {sess.running || 0} running</span>
        <button onClick={save} disabled={busy || !dirty} className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-sm disabled:opacity-50 dark:border-neutral-700"><Save className="h-4 w-4" /> Save</button>
        {live && <button onClick={unpublish} disabled={busy} className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-sm dark:border-neutral-700"><Pause className="h-4 w-4" /> Pause</button>}
        <button onClick={publish} disabled={busy} className="flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"><Rocket className="h-4 w-4" /> {live ? 'Publish changes' : 'Publish'}</button>
      </div>
      {msg.text && <p role={msg.type === 'error' ? 'alert' : 'status'} className={`mb-2 rounded-lg px-3 py-1.5 text-sm ${msg.type === 'error' ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300' : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'}`}>{msg.text}</p>}
      {problems.length > 0 && (
        <ul className="mb-2 list-disc rounded-lg bg-amber-50 py-1.5 pl-7 pr-3 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200" aria-label="Problems">
          {problems.slice(0, 5).map((p, i) => <li key={i}><button className="underline" onClick={() => p.nodeId && setSelected(p.nodeId)}>{p.nodeId ? `${NODE_META[graph.nodes.find((n) => n.id === p.nodeId)?.type]?.label || 'Step'}: ` : ''}{p.message}</button></li>)}
          {problems.length > 5 && <li>and {problems.length - 5} more</li>}
        </ul>
      )}
      {connecting && <p className="mb-2 text-xs text-orange-700">Now click the step this should lead to. <button className="underline" onClick={() => setConnecting(null)}>Cancel</button></p>}

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[1fr_320px]">
        <div className="flex min-h-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Add a step">
            <span className="text-xs text-gray-500">Add:</span>
            {ADDABLE.map((t) => <button key={t} onClick={() => addNode(t)} className="flex items-center gap-1 rounded-full border border-gray-300 px-2.5 py-1 text-xs hover:border-orange-400 dark:border-neutral-700"><Plus className="h-3 w-3" />{NODE_META[t].label}</button>)}
          </div>
          <div className="min-h-0 flex-1">
            <FlowCanvas graph={graph} selectedId={selected} problems={problems} connecting={connecting}
              onSelect={setSelected}
              onMove={(nid, x, y) => edit((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === nid ? { ...n, position: { x, y } } : n)) }))}
              onConnectStart={(source, handle) => setConnecting((c) => (c && c.source === source && c.handle === handle ? null : { source, handle }))}
              onConnect={connect}
              onDeleteEdge={(ed) => edit((g) => ({ ...g, edges: g.edges.filter((e) => e !== ed) }))} />
          </div>
        </div>
        <aside className="flex min-h-0 flex-col gap-2">
          <div className="flex gap-1 text-sm" role="tablist">
            {[['test', 'Test chat'], ['step', node ? NODE_META[node.type].label : 'Step'], ['trigger', 'Trigger']].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1 ${tab === k ? 'bg-orange-100 font-semibold text-orange-800 dark:bg-orange-950 dark:text-orange-200' : 'text-gray-600 dark:text-neutral-400'}`}>{l}</button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-gray-200 p-3 dark:border-neutral-800" hidden={tab === 'test'}>
            {tab === 'trigger' && <TriggerConfig flow={flow} onChange={patchFlow} />}
            {tab === 'step' && (node && node.type !== 'start' ? <NodeConfig key={node.id} node={node} graph={graph} fields={fields} agents={agents} onChange={setConfig} onDelete={() => removeNode(node.id)} /> : <p className="text-sm text-gray-500">{node?.type === 'start' ? 'Set how the flow starts on the Trigger tab.' : 'Click a step on the canvas to edit it.'}</p>)}
          </div>
          <div className="min-h-0 flex-1" hidden={tab !== 'test'}><TestChat graph={graph} /></div>
        </aside>
      </div>
    </main>
  )
}
