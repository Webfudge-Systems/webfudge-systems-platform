'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Badge, Button, Input, TabsWithActions, DetailSkeleton } from '@webfudge/ui'
import { AccessNote, Notice, Page } from '../../../components/shared'
import ConnectPageHeader from '../../../components/ConnectPageHeader'
import { useParams } from 'next/navigation'
import { Save, Rocket, Pause, Plus } from 'lucide-react'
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

  if (role && !ok) return <AccessNote title="Chatbot flows">Only managers and admins can build chatbot flows.</AccessNote>
  if (!flow) return <Page title="Chatbot flow" showBack>{msg.text ? <Notice tone={msg.type === 'error' ? 'error' : 'info'}>{msg.text}</Notice> : <DetailSkeleton label="Loading flow" />}</Page>
  const live = flow.status === 'active'
  const sess = flow.sessions || {}

  return (
    <div className="flex h-[calc(100dvh-2.5rem)] min-h-[36rem] flex-col p-4 md:p-6">
      <ConnectPageHeader
        title={flow.name || 'Untitled flow'}
        subtitle={`${sess.total || 0} chats · ${sess.running || 0} running`}
        showBack
        breadcrumb={[{ label: 'Chatbot flows', href: '/flows' }, { label: flow.name || 'Flow' }]}
        actions={(
          <>
            <Badge variant={live ? 'success' : flow.status === 'paused' ? 'warning' : 'default'}>{live ? `Live · v${flow.publishedVersion}` : flow.status === 'paused' ? 'Paused' : 'Draft'}</Badge>
            <Button variant="secondary" rounded="pill" onClick={save} disabled={busy || !dirty}><Save className="mr-2 h-4 w-4" />Save</Button>
            {live && <Button variant="secondary" rounded="pill" onClick={unpublish} disabled={busy}><Pause className="mr-2 h-4 w-4" />Pause</Button>}
            <Button rounded="pill" onClick={publish} disabled={busy}><Rocket className="mr-2 h-4 w-4" />{live ? 'Publish changes' : 'Publish'}</Button>
          </>
        )}
      />
      <Input aria-label="Flow name" containerClassName="mb-3 max-w-sm" value={flow.name} onChange={(e) => patchFlow({ name: e.target.value })} />
      {msg.text && <div className="mb-2"><Notice tone={msg.type === 'error' ? 'error' : 'success'}>{msg.text}</Notice></div>}
      {problems.length > 0 && (
        <ul className="mb-2 list-disc rounded-ctl bg-sand-soft py-2 pl-8 pr-3 text-xs text-sand-ink" aria-label="Problems">
          {problems.slice(0, 5).map((p, i) => <li key={i}><button className="underline" onClick={() => p.nodeId && setSelected(p.nodeId)}>{p.nodeId ? `${NODE_META[graph.nodes.find((n) => n.id === p.nodeId)?.type]?.label || 'Step'}: ` : ''}{p.message}</button></li>)}
          {problems.length > 5 && <li>and {problems.length - 5} more</li>}
        </ul>
      )}
      {connecting && <p className="mb-2 text-xs text-accent">Now click the step this should lead to. <button className="underline" onClick={() => setConnecting(null)}>Cancel</button></p>}

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-h-0 min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Add a step">
            <span className="text-xs text-ink-2">Add:</span>
            {ADDABLE.map((t) => <button key={t} onClick={() => addNode(t)} className="flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-ink-2 shadow-card hover:text-ink"><Plus className="h-3 w-3" />{NODE_META[t].label}</button>)}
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
        <aside className="flex min-h-0 min-w-0 flex-col gap-2">
          <TabsWithActions variant="pill" tabs={[{ key: 'test', label: 'Test chat' }, { key: 'step', label: node ? NODE_META[node.type].label : 'Step' }, { key: 'trigger', label: 'Trigger' }]} activeTab={tab} onTabChange={setTab} />
          <div className="min-h-0 flex-1 overflow-y-auto rounded-card bg-white p-4 shadow-card" hidden={tab === 'test'}>
            {tab === 'trigger' && <TriggerConfig flow={flow} onChange={patchFlow} />}
            {tab === 'step' && (node && node.type !== 'start' ? <NodeConfig key={node.id} node={node} graph={graph} fields={fields} agents={agents} onChange={setConfig} onDelete={() => removeNode(node.id)} /> : <p className="text-sm text-ink-2">{node?.type === 'start' ? 'Set how the flow starts on the Trigger tab.' : 'Click a step on the canvas to edit it.'}</p>)}
          </div>
          <div className="min-h-0 flex-1" hidden={tab !== 'test'}><TestChat graph={graph} /></div>
        </aside>
      </div>
    </div>
  )
}
