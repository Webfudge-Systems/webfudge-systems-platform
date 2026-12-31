'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { MessageCircle, Pause, Play, Save, X } from 'lucide-react'
import { Button, DetailSkeleton, EmptyState, FlowBuilderFrame, FlowCanvas, InlineNotice, Modal, WorkflowStatusBadge, useHistoryState } from '@webfudge/ui'
import { AccessNote, Page } from '../../../components/shared'
import ConnectPageHeader from '../../../components/ConnectPageHeader'
import { useConnectRole } from '../../../lib/useConnectRole'
import { connectCan } from '../../../lib/roles'
import { getFlow, saveFlow, publishFlow, unpublishFlow, flowFields, flowAgents } from '../../../lib/flowsApi'
import NodeConfig, { TriggerConfig } from '../../../components/flows/NodeConfig'
import TestChat from '../../../components/flows/TestChat'
import { canvasEdges, canvasNodes, normalize, ops, setConfig, stepGroups, uid } from '../../../components/flows/nodeMeta'

const BLANK = { nodes: [], edges: [] }
const UNTITLED = 'Untitled flow'
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const shot = (f, g) => JSON.stringify([f?.name, f?.triggerType, f?.triggerConfig, g])

export default function FlowEditor() {
  const { id } = useParams()
  const router = useRouter()
  const { role } = useConnectRole()
  const history = useHistoryState(BLANK)
  const { value: graph, set: change, reset } = history
  const [flow, setFlow] = useState(null)
  const [failed, setFailed] = useState('')
  const [saved, setSaved] = useState('')
  const [selected, setSelected] = useState(null)
  const [testing, setTesting] = useState(false)
  const [problems, setProblems] = useState([])
  const [fields, setFields] = useState(null)
  const [agents, setAgents] = useState([])
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(null)
  const [fitKey, setFitKey] = useState(0)
  const [leaveTo, setLeaveTo] = useState(null)
  const ok = role && connectCan(role, 'templates')

  const open = useCallback(() => getFlow(id).then((f) => {
    const g = normalize(f.draftGraph)
    setFlow(f)
    reset(g)
    setSaved(shot(f, g))
    setProblems(f.status === 'draft' ? [] : f.problems || [])
    setFitKey((k) => k + 1)
  }).catch((e) => setFailed(e.message)), [id, reset])
  useEffect(() => {
    if (!ok) return
    open()
    flowFields().then(setFields).catch(() => {})
    flowAgents().then(setAgents).catch(() => {})
  }, [ok, open])

  const live = flow?.status === 'active'
  const dirty = Boolean(flow) && shot(flow, graph) !== saved
  const node = graph.nodes.find((n) => n.id === selected) || null
  const steps = graph.nodes.filter((n) => n.type !== 'start').length

  // ── editing ─────────────────────────────────────────────────────────────
  const edit = useCallback((fn, key, about) => {
    setNotice(null)
    setProblems((p) => (about ? p.filter((x) => x.nodeId !== about) : p.length ? [] : p))
    change(fn, key)
  }, [change])
  const patchFlow = (p) => { setNotice(null); setFlow((f) => ({ ...f, ...p })) }
  const select = useCallback((nid) => { setSelected(nid); if (nid) setTesting(false) }, [])
  const add = (type, at, point) => {
    const out = ops.add(graph, type, at, point, selected)
    edit(() => out.graph)
    select(out.id)
  }
  const remove = (nid) => {
    if (graph.nodes.find((n) => n.id === nid)?.type === 'start') return
    edit((g) => ops.remove(g, nid))
    setSelected((s) => (s === nid ? null : s))
  }
  const duplicate = (nid) => {
    const n = graph.nodes.find((x) => x.id === nid)
    const copy = { ...n, id: uid(n.type.slice(0, 3)), config: JSON.parse(JSON.stringify(n.config || {})), position: { x: n.position.x + 304, y: n.position.y } }
    edit((g) => ({ ...g, nodes: [...g.nodes, copy] }))
    select(copy.id)
  }
  const onMove = useCallback((nid, x, y) => change((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === nid ? { ...n, position: { x, y } } : n)) })), [change])

  // ── save and switch on ──────────────────────────────────────────────────
  const save = async () => {
    const cfg = flow.triggerConfig || {}
    const body = { name: flow.name?.trim() || UNTITLED, triggerType: flow.triggerType, triggerConfig: cfg.keywords ? { ...cfg, keywords: cfg.keywords.map((k) => k.trim()).filter(Boolean) } : cfg, draftGraph: graph, settings: flow.settings }
    const f = { ...(await saveFlow(id, body)), triggerConfig: body.triggerConfig }
    setFlow(f)
    setSaved(shot(f, graph))
    return f
  }
  const run = async (what, fn) => {
    setBusy(what)
    setNotice(null)
    try {
      await fn()
    } catch (e) {
      const list = e.details?.problems || []
      setProblems(list)
      const first = list.find((p) => p.nodeId)
      if (first) select(first.nodeId)
      setNotice({ tone: list.length ? 'warning' : 'error', text: list.length > 1 ? `${list.length} things to finish first. They are marked on the canvas.` : list[0]?.message || e.message })
    } finally {
      setBusy(null)
    }
  }
  const onSave = () => run('save', async () => { await save(); setNotice({ tone: 'success', text: live ? 'Saved. Publish it to use it in new chats.' : 'Saved as a draft.' }) })
  const publish = () => run('publish', async () => {
    if (dirty) await save()
    const f = await publishFlow(id)
    setFlow((x) => ({ ...x, status: f.status, publishedVersion: f.publishedVersion }))
    setProblems([])
    setNotice({ tone: 'success', text: live ? 'Published. New chats use this version.' : 'It is on. New chats use it from now.' })
  })
  const pause = () => run('pause', async () => {
    const f = await unpublishFlow(id)
    setFlow((x) => ({ ...x, status: f.status }))
    setNotice({ tone: 'info', text: 'Paused. Chats that were running in it were stopped.' })
  })
  useEffect(() => {
    if (!notice || !['success', 'info'].includes(notice.tone)) return undefined
    const t = setTimeout(() => setNotice(null), 5000)
    return () => clearTimeout(t)
  }, [notice])

  // ── do not lose work ────────────────────────────────────────────────────
  useEffect(() => {
    if (!dirty) return undefined
    const unload = (e) => { e.preventDefault(); e.returnValue = '' }
    const click = (e) => {
      const a = e.target.closest?.('a[href]')
      if (!a || a.target === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey || a.origin !== window.location.origin) return
      e.preventDefault()
      e.stopPropagation()
      setLeaveTo(a.pathname + a.search)
    }
    window.addEventListener('beforeunload', unload)
    document.addEventListener('click', click, true)
    return () => {
      window.removeEventListener('beforeunload', unload)
      document.removeEventListener('click', click, true)
    }
  }, [dirty])

  const { triggerType, triggerConfig } = flow || {}
  const drawn = useMemo(() => canvasNodes(graph, { flow: { triggerType, triggerConfig }, problems }), [graph, triggerType, triggerConfig, problems])
  const lines = useMemo(() => canvasEdges(graph.edges), [graph.edges])

  if (role && !ok) return <AccessNote title="Chatbot flows">Only managers and admins can build chatbot flows.</AccessNote>
  if (!flow) {
    return (
      <Page title="Chatbot flow" showBack>
        {failed ? <EmptyState title="This flow could not be opened" description={failed} action={<Button rounded="pill" onClick={() => router.push('/flows')}>Back to flows</Button>} /> : <DetailSkeleton label="Loading flow" />}
      </Page>
    )
  }

  let side = null
  if (testing) side = <TestChat graph={graph} onClose={() => setTesting(false)} />
  else if (node?.type === 'start') side = <TriggerConfig flow={flow} onChange={patchFlow} onClose={() => setSelected(null)} />
  else if (node) {
    side = (
      <NodeConfig
        node={node}
        graph={graph}
        fields={fields}
        agents={agents}
        problem={problems.find((p) => p.nodeId === node.id)?.message}
        onChange={(config, key) => edit((g) => setConfig(g, node.id, config), `${node.id}:${key}`, node.id)}
        onDelete={() => remove(node.id)}
        onClose={() => setSelected(null)}
      />
    )
  }

  return (
    <div className="flex h-full flex-col p-4 md:p-6">
      <ConnectPageHeader
        title={(
          <input
            aria-label="Flow name"
            value={flow.name || ''}
            maxLength={120}
            placeholder={UNTITLED}
            onChange={(e) => patchFlow({ name: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
            style={{ width: `clamp(12rem, ${(flow.name || UNTITLED).length + 3}ch, 24rem)`, maxWidth: '24vw' }}
            className="-ml-2 truncate rounded-ctl bg-transparent px-2 text-ink transition-colors placeholder:text-ink-3 hover:bg-canvas focus:bg-canvas focus:outline-none"
          />
        )}
        showBack
        onBack={() => (dirty ? setLeaveTo('/flows') : router.push('/flows'))}
        breadcrumb={[{ label: 'Chatbot flows', href: '/flows' }, { label: 'Edit' }]}
        actions={(
          <div className="flex items-center gap-2">
            <WorkflowStatusBadge status={flow.status} className="mr-1" />
            <Button variant="secondary" rounded="pill" title="Test chat" aria-pressed={testing} onClick={() => { setSelected(null); setTesting((t) => !t) }}><MessageCircle className="h-4 w-4 xl:mr-2" /><span className="sr-only xl:not-sr-only">Test chat</span></Button>
            {live ? <Button variant="secondary" rounded="pill" title="Pause" loading={busy === 'pause'} disabled={Boolean(busy)} onClick={pause}><Pause className="h-4 w-4 xl:mr-2" /><span className="sr-only xl:not-sr-only">Pause</span></Button> : null}
            <Button variant="secondary" rounded="pill" title="Save" loading={busy === 'save'} disabled={Boolean(busy) || !dirty} onClick={onSave}><Save className="h-4 w-4 xl:mr-2" /><span className="sr-only xl:not-sr-only">Save</span></Button>
            <Button rounded="pill" loading={busy === 'publish'} disabled={Boolean(busy)} onClick={publish}><Play className="mr-2 h-4 w-4" />{live ? 'Publish' : 'Turn on'}</Button>
          </div>
        )}
      />
      <FlowBuilderFrame groups={stepGroups} onPick={(item) => add(item.id, null, null)} panel={side}>
        <FlowCanvas
          aria-label={flow.name || UNTITLED}
          className="h-full"
          nodes={drawn}
          edges={lines}
          selectedId={selected}
          onSelect={select}
          onMove={onMove}
          onConnect={(s, h, t) => { if (s !== t && graph.nodes.find((n) => n.id === t)?.type !== 'start') edit((g) => ops.connect(g, s, h, t)) }}
          onRemoveEdge={(eid) => edit((g) => ({ ...g, edges: g.edges.filter((e) => e.id !== eid) }))}
          onRemoveNode={remove}
          onDuplicateNode={duplicate}
          stepGroups={stepGroups}
          onAddStep={add}
          onTidy={(sizes) => { change((g) => ops.tidy(g, sizes)); setFitKey((k) => k + 1) }}
          history={history}
          live={live && !dirty}
          fitKey={fitKey}
          corner={notice ? (
            <InlineNotice key={notice.text} tone={notice.tone} className="flex items-center gap-2 !py-1.5 !pl-3.5 !pr-1.5 !text-xs font-medium">
              <span>{notice.text}</span>
              <Button variant="ghost" size="sm" className="h-6 w-6 shrink-0 !p-0" aria-label="Dismiss" title="Dismiss" onClick={() => setNotice(null)}><X className="h-3 w-3" /></Button>
            </InlineNotice>
          ) : (
            <span className="rounded-pill bg-white/90 px-3 py-1.5 text-xs text-ink-2 ring-1 ring-line">
              {plural(steps, 'step')}{problems.length ? ` · ${problems.length} to finish` : ''}{dirty ? ' · not saved' : ''}{flow.sessions?.total ? ` · ${plural(flow.sessions.total, 'chat')} so far` : ''}
            </span>
          )}
        />
      </FlowBuilderFrame>

      <Modal isOpen={Boolean(leaveTo)} onClose={() => setLeaveTo(null)} title="Save before you go?" subtitle="This flow has changes that are not saved." size="sm">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" rounded="pill" onClick={() => { setSaved(shot(flow, graph)); router.push(leaveTo) }}>Leave without saving</Button>
          <Button rounded="pill" loading={busy === 'save'} onClick={() => run('save', async () => { await save(); router.push(leaveTo) })}>Save and leave</Button>
        </div>
      </Modal>
    </div>
  )
}
