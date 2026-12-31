'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FlaskConical, History, Pause, Play, Save, X } from 'lucide-react';
import {
  Button, DetailSkeleton, EmptyState, FlowBuilderFrame, FlowCanvas, FlowPanel, InlineNotice, Modal, NexaOrb, WorkflowStatusBadge, useHistoryState,
} from '@webfudge/ui';
import CRMPageHeader from '../../../components/CRMPageHeader';
import { generateWorkflowFromPrompt, getWorkflow, pauseWorkflow, publishWorkflow, runTestWorkflow, saveWorkflow } from '../services/automationService';
import { START_ID, canvasEdges, canvasNodes, problemOf, stepGroups, traceOf, triggerIn } from '../utils/steps';
import { addStep, connect, duplicateStep, fromTemplate, normalize, removeStep, tidy } from '../utils/graph';
import { ASK_KEY, TEMPLATES } from '../utils/templates';
import AskNexa from './AskNexa';
import RunsPanel from './RunsPanel';
import StepSettings from './StepSettings';
import useLookups from './useLookups';

const BLANK = { nodes: [], edges: [] };
const UNTITLED = 'Untitled automation';
const FIRST_IDEAS = [
  'When a new lead comes from the website, email them and create a call task for tomorrow',
  'When someone asks about pricing in chat, let Nexa reply and notify the owner',
  'When a deal is won, create a project and tell the owner',
];
const CHANGE_IDEAS = ['Wait two days before the last step', 'Only do this for deals above 1 lakh', 'Also notify the owner at the end'];
const shot = (name, g) => JSON.stringify([name, g.nodes.map(({ id, typeId, label, position, config }) => [id, typeId, label, position, config]), g.edges.map((e) => [e.sourceNodeId, e.sourceHandle, e.targetNodeId])]);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function AutomationBuilderPage({ workflowId }) {
  const router = useRouter();
  const { look, meta } = useLookups();
  const flow = useHistoryState(BLANK);
  const { value: graph, set: change, reset } = flow;
  const [record, setRecord] = useState(null); // { id, status } once it is saved
  const [name, setName] = useState('');
  const [saved, setSaved] = useState(() => shot('', BLANK));
  const [loadState, setLoadState] = useState(workflowId ? 'loading' : 'ready');
  const [fitKey, setFitKey] = useState(0);
  const [selected, setSelected] = useState(null);
  const [panel, setPanel] = useState(null); // 'nexa' | 'history'
  const [trace, setTrace] = useState(null); // { results, lit, note, tone }
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(null);
  const [talk, setTalk] = useState([]);
  const [leaveTo, setLeaveTo] = useState(null);

  const canEdit = meta ? meta.canEdit : true;
  const aiOn = canEdit && meta?.aiEnabled !== false;
  const live = record?.status === 'active';
  const dirty = canEdit && shot(name, graph) !== saved;
  const node = graph.nodes.find((n) => n.id === selected) || null;
  const problems = useMemo(() => graph.nodes.map((n) => ({ id: n.id, message: problemOf(n, graph.nodes) })).filter((p) => p.message), [graph.nodes]);
  const steps = graph.nodes.filter((n) => n.type !== 'trigger').length;

  const open = useCallback((title, g) => {
    setName(title);
    reset(g);
    setFitKey((k) => k + 1);
  }, [reset]);

  // ── Nexa ────────────────────────────────────────────────────────────────
  const latest = useRef(graph);
  latest.current = graph;
  const ask = useCallback(async (prompt) => {
    setPanel('nexa');
    setSelected(null);
    setTrace(null);
    setTalk((t) => [...t, { from: 'you', text: prompt }]);
    setBusy('nexa');
    try {
      const had = latest.current.nodes.length > 0;
      const out = await generateWorkflowFromPrompt(prompt, latest.current);
      const next = tidy(normalize(out.graph));
      change(next);
      setFitKey((k) => k + 1);
      setName((n) => (n.trim() ? n : out.name));
      const left = next.nodes.filter((n) => problemOf(n, next.nodes)).length;
      setTalk((t) => [...t, { from: 'nexa', text: `${had ? 'I changed it' : 'I built it'}: ${plural(next.nodes.length - 1, 'step')}. ${left ? `${plural(left, 'step')} still ${left === 1 ? 'needs' : 'need'} a detail from you, marked on the canvas.` : 'Run a test to see what it would do.'}` }]);
    } catch (e) {
      setTalk((t) => [...t, { from: 'nexa', failed: true, text: e?.message || 'That did not work. Please try again.' }]);
    } finally {
      setBusy(null);
    }
  }, [change]);

  // ── open: a saved one, a template, or a request typed on the list page ───
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (workflowId) {
      getWorkflow(workflowId).then((w) => {
        const g = normalize(w);
        open(w.name || '', g);
        setSaved(shot(w.name || '', g));
        setRecord({ id: w.id, status: w.status });
        setLoadState('ready');
      }).catch((e) => setLoadState(e?.message || 'Could not open this automation.'));
      return;
    }
    const template = TEMPLATES.find((t) => t.id === new URLSearchParams(window.location.search).get('template'));
    if (template) open(template.name, fromTemplate(template));
    const wish = window.sessionStorage.getItem(ASK_KEY);
    window.sessionStorage.removeItem(ASK_KEY);
    if (wish && !template) ask(wish);
  }, [workflowId, open, ask]);

  // ── editing ─────────────────────────────────────────────────────────────
  const edit = useCallback((fn, key) => {
    setTrace(null);
    setNotice(null);
    change(fn, key);
  }, [change]);
  const select = useCallback((id) => {
    setSelected(id === START_ID ? null : id);
    if (id && id !== START_ID) setPanel(null);
  }, []);
  const add = (typeId, at, point) => {
    const from = at?.source === START_ID ? null : at;
    const out = addStep(graph, typeId, from, point, selected);
    edit(() => out.graph);
    select(out.id);
  };
  const patch = (id, fn, key) => edit((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? fn(n) : n)) }), key);
  const onMove = useCallback((id, x, y) => change((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, position: { x, y } } : n)) })), [change]);

  // ── save, switch on, test ───────────────────────────────────────────────
  const save = async () => {
    const title = name.trim() || UNTITLED;
    const w = await saveWorkflow({ id: record?.id, name: title, nodes: graph.nodes, edges: graph.edges });
    if (!record?.id) window.history.replaceState(null, '', `/automations/${w.id}`);
    setName(title);
    setSaved(shot(title, graph));
    setRecord({ id: w.id, status: w.status });
    return w;
  };
  const run = async (what, fn) => {
    setBusy(what);
    setNotice(null);
    try {
      return await fn();
    } catch (e) {
      const first = e?.details?.steps?.[0];
      if (first) select(first.nodeId);
      setNotice({ tone: 'error', text: e?.message || 'Something went wrong. Please try again.' });
      return null;
    } finally {
      setBusy(null);
    }
  };
  const onSave = () => run('save', async () => {
    const w = await save();
    setNotice(live && w.status !== 'active' ? { tone: 'warning', text: 'Saved, and paused because a step is not finished yet.' } : { tone: 'success', text: live ? 'Saved. New runs use this version.' : 'Saved as a draft.' });
  });
  const blocked = () => {
    if (!triggerIn(graph.nodes)) return 'Choose what starts this automation first.';
    if (!steps) return 'Add at least one step after the start.';
    if (!problems.length) return null;
    select(problems[0].id);
    return problems[0].message;
  };
  const switchOn = () => {
    const stop = blocked();
    if (stop) { setNotice({ tone: 'warning', text: stop }); return; }
    run('switch', async () => {
      const w = dirty || !record ? await save() : record;
      setRecord({ id: w.id, status: (await publishWorkflow(w.id)).status });
      setNotice({ tone: 'success', text: 'It is on. It runs by itself from now.' });
    });
  };
  const switchOff = () => run('switch', async () => {
    setRecord({ id: record.id, status: (await pauseWorkflow(record.id)).status });
    setNotice({ tone: 'info', text: 'Paused. Nothing new will start.' });
  });
  const test = () => {
    const stop = blocked();
    if (stop) { setNotice({ tone: 'warning', text: stop }); return; }
    run('test', async () => {
      const out = await runTestWorkflow({ id: record?.id, name: name.trim() || UNTITLED, nodes: graph.nodes, edges: graph.edges });
      const failed = out.steps.filter((s) => s.status === 'would_fail').length;
      setSelected(null);
      setPanel(null);
      setTrace({
        ...traceOf(out.steps, graph.nodes, graph.edges),
        tone: failed ? 'error' : 'success',
        note: `${failed ? `${plural(failed, 'step')} would fail` : `${out.steps.length} of ${plural(steps, 'step')} would run`}. Tried with ${out.sample?.label || 'an example'}${out.sample?.real ? '' : ' (made-up example)'}, nothing was sent or saved.`,
      });
    });
  };
  const showRun = useCallback((r) => setTrace(r ? { ...traceOf(r.steps, latest.current.nodes, latest.current.edges), quiet: true } : null), []);

  useEffect(() => {
    if (!notice || !['success', 'info'].includes(notice.tone)) return undefined;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  // ── do not lose work ────────────────────────────────────────────────────
  useEffect(() => {
    if (!dirty) return undefined;
    const unload = (e) => { e.preventDefault(); e.returnValue = ''; };
    const click = (e) => {
      const a = e.target.closest?.('a[href]');
      if (!a || a.target === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey || a.origin !== window.location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo(a.pathname + a.search);
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('click', click, true);
    };
  }, [dirty]);

  const drawn = useMemo(() => canvasNodes(graph.nodes, look, trace?.results), [graph.nodes, look, trace]);
  const lines = useMemo(() => canvasEdges(graph.edges), [graph.edges]);
  const groups = useMemo(() => stepGroups(graph.nodes, meta), [graph.nodes, meta]);

  const said = notice || (trace?.note ? { tone: trace.tone, text: trace.note } : null);

  const header = (
    <CRMPageHeader
      title={canEdit && loadState === 'ready' ? (
        <input
          aria-label="Automation name"
          value={name}
          maxLength={120}
          placeholder={UNTITLED}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          style={{ width: `clamp(12rem, ${(name || UNTITLED).length + 3}ch, 24rem)`, maxWidth: '24vw' }}
          className="-ml-2 truncate rounded-ctl bg-transparent px-2 text-ink transition-colors placeholder:text-ink-3 hover:bg-canvas focus:bg-canvas focus:outline-none"
        />
      ) : name || 'Automation'}
      breadcrumb={[{ label: 'Automations', href: '/automations' }, { label: record || workflowId ? 'Edit' : 'New' }]}
      onBack={() => (dirty ? setLeaveTo('/automations') : router.push('/automations'))}
      actions={loadState === 'ready' ? (
        <div className="flex items-center gap-2">
          <WorkflowStatusBadge status={record?.status || 'draft'} className="mr-1" />
          {record ? <Button variant="ghost" className="h-10 w-10 !p-0" aria-label="History" title="History" aria-pressed={panel === 'history'} onClick={() => { setSelected(null); setPanel((p) => (p === 'history' ? null : 'history')); }}><History className="h-4 w-4" /></Button> : null}
          {canEdit ? (
            <>
              <Button variant="secondary" rounded="pill" title="Test" loading={busy === 'test'} disabled={Boolean(busy)} onClick={test}><FlaskConical className="h-4 w-4 xl:mr-2" /><span className="sr-only xl:not-sr-only">Test</span></Button>
              {live ? <Button variant="secondary" rounded="pill" title="Pause" loading={busy === 'switch'} disabled={Boolean(busy)} onClick={switchOff}><Pause className="h-4 w-4 xl:mr-2" /><span className="sr-only xl:not-sr-only">Pause</span></Button> : null}
              <Button variant={live && dirty ? 'primary' : 'secondary'} rounded="pill" title="Save" loading={busy === 'save'} disabled={Boolean(busy) || (!dirty && Boolean(record))} onClick={onSave}><Save className="h-4 w-4 xl:mr-2" /><span className="sr-only xl:not-sr-only">Save</span></Button>
              {live ? null : <Button rounded="pill" loading={busy === 'switch'} disabled={Boolean(busy)} onClick={switchOn}><Play className="mr-2 h-4 w-4" />Turn on</Button>}
            </>
          ) : null}
        </div>
      ) : null}
    />
  );

  if (loadState !== 'ready') {
    return (
      <div className="flex h-full flex-col p-4 md:p-6">
        {header}
        {loadState === 'loading' ? <DetailSkeleton label="Loading automation" /> : <EmptyState title="This automation could not be opened" description={loadState} action={<Button rounded="pill" onClick={() => router.push('/automations')}>Back to automations</Button>} />}
      </div>
    );
  }

  let side = null;
  if (node) {
    side = (
      <StepSettings
        node={node}
        nodes={graph.nodes}
        look={look}
        meta={meta}
        readOnly={!canEdit}
        onChange={(p) => patch(node.id, (n) => ({ ...n, config: { ...n.config, ...p } }), `${node.id}:${Object.keys(p)[0]}`)}
        onLabel={(label) => patch(node.id, (n) => ({ ...n, label }), `${node.id}:label`)}
        onRemove={() => { edit((g) => removeStep(g, node.id)); setSelected(null); }}
        onClose={() => setSelected(null)}
      />
    );
  } else if (panel === 'history') {
    side = <RunsPanel workflowId={record?.id} events={meta?.events} canEdit={canEdit} onShow={showRun} onClose={() => { setPanel(null); setTrace(null); }} />;
  } else if (panel === 'nexa') {
    side = (
      <FlowPanel title="Fudge Nexa" subtitle="Builds and changes this automation" onClose={() => setPanel(null)}>
        <AskNexa
          compact
          autoFocus
          busy={busy === 'nexa'}
          title={busy === 'nexa' ? 'Working on it' : graph.nodes.length ? 'What should change?' : 'What should happen, and when?'}
          placeholder={graph.nodes.length ? 'Wait two days before the email' : 'When a new lead comes in…'}
          ideas={talk.length ? [] : graph.nodes.length ? CHANGE_IDEAS : FIRST_IDEAS}
          onAsk={ask}
        />
        {talk.length ? (
          <ul className="mt-5 space-y-2.5" aria-live="polite">
            {talk.map((m, i) => (
              <li key={i} className={`fudge-rise rounded-card px-3.5 py-2.5 text-sm leading-relaxed ${m.from === 'you' ? 'ml-8 bg-canvas text-ink' : m.failed ? 'mr-4 bg-rose-soft text-rose-ink' : 'mr-4 bg-accent-soft/60 text-ink'}`}>{m.text}</li>
            ))}
          </ul>
        ) : null}
        {talk.some((m) => m.from === 'nexa' && !m.failed) && flow.canUndo ? <Button variant="ghost" size="sm" className="mt-2" disabled={Boolean(busy)} onClick={flow.undo}>Undo the last change</Button> : null}
      </FlowPanel>
    );
  }

  return (
    <div className="flex h-full flex-col p-4 md:p-6">
      {header}
      <FlowBuilderFrame groups={groups} palette={canEdit} onPick={(item) => add(item.id, null, null)} panel={side}>
        <FlowCanvas
          aria-label={name || UNTITLED}
          className="h-full"
          nodes={drawn}
          edges={lines}
          selectedId={selected}
          onSelect={select}
          onMove={onMove}
          onConnect={(s, h, t) => edit((g) => connect(g, s, h, t))}
          onRemoveEdge={(id) => edit((g) => ({ ...g, edges: g.edges.filter((e, i) => (e.id || `e-${i}`) !== id) }))}
          onRemoveNode={(id) => { edit((g) => removeStep(g, id)); setSelected((s) => (s === id ? null : s)); }}
          onDuplicateNode={(id) => { const out = duplicateStep(graph, id); edit(() => out.graph); select(out.id); }}
          stepGroups={groups}
          onAddStep={add}
          onTidy={(sizes) => { change((g) => tidy(g, sizes)); setFitKey((k) => k + 1); }}
          history={flow}
          readOnly={!canEdit}
          live={live && !dirty}
          litEdges={trace?.lit}
          fitKey={fitKey}
          corner={(
            <div className="flex flex-wrap items-center gap-2">
              {said ? (
                <InlineNotice key={said.text} tone={said.tone} className="flex items-center gap-2 !py-1.5 !pl-3.5 !pr-1.5 !text-xs font-medium">
                  <span>{said.text}</span>
                  <button type="button" aria-label="Dismiss" title="Dismiss" onClick={() => (notice ? setNotice(null) : setTrace(null))} className="grid h-6 w-6 shrink-0 place-items-center rounded-full hover:bg-white/60"><X className="h-3 w-3" /></button>
                </InlineNotice>
              ) : (
                <>
                  {aiOn && panel !== 'nexa' ? (
                    <button type="button" onClick={() => { setSelected(null); setPanel('nexa'); }} className="flex items-center gap-2 rounded-pill bg-white py-1 pl-1.5 pr-3.5 text-[13px] font-medium text-ink shadow-card ring-1 ring-line transition-colors hover:bg-canvas">
                      <NexaOrb size="sm" animate={false} /> Ask Nexa
                    </button>
                  ) : null}
                  <span className="rounded-pill bg-white/90 px-3 py-1.5 text-xs text-ink-2 ring-1 ring-line">
                    {plural(steps, 'step')}{problems.length ? ` · ${problems.length} to finish` : ''}{dirty ? ' · not saved' : ''}
                  </span>
                </>
              )}
            </div>
          )}
        />
      </FlowBuilderFrame>

      <Modal isOpen={Boolean(leaveTo)} onClose={() => setLeaveTo(null)} title="Save before you go?" subtitle="This automation has changes that are not saved." size="sm">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" rounded="pill" onClick={() => { setSaved(shot(name, graph)); router.push(leaveTo); }}>Leave without saving</Button>
          <Button rounded="pill" loading={busy === 'save'} onClick={() => run('save', async () => { await save(); router.push(leaveTo); })}>Save and leave</Button>
        </div>
      </Modal>
    </div>
  );
}
