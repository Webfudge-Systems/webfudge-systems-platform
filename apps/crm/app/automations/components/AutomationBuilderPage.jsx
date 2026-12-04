'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Play, Upload, Save, ChevronLeft, Loader2, CheckCircle2, AlertTriangle, History, Sparkles, Pause } from 'lucide-react';
import { Button, Modal, LoadingSpinner, WorkflowStatusBadge } from '@webfudge/ui';
import CRMPageHeader from '../../../components/CRMPageHeader';
import NodeLibrary from './NodeLibrary';
import AutomationCanvas from './AutomationCanvas';
import NodeConfigPanel from './NodeConfigPanel';
import { useAutomationBuilder } from '../hooks/useAutomationBuilder';
import ExecutionLogsPanel from './ExecutionLogsPanel';
import { getWorkflow, saveWorkflow, runTestWorkflow, publishWorkflow, pauseWorkflow, getWorkflowMeta } from '../services/automationService';
import { generateWorkflowFromPrompt } from '../utils/aiWorkflowGenerator';

// ─── Toast notification ───────────────────────────────────────────────────────

function Toast({ message, type = 'success', onDismiss }) {
  useEffect(() => {
    const t = setTimeout(onDismiss, 3500);
    return () => clearTimeout(t);
  }, [onDismiss]);

  const styles = {
    success: 'bg-green-50 border-green-200 text-green-800',
    error: 'bg-red-50 border-red-200 text-red-800',
    info: 'bg-blue-50 border-blue-200 text-blue-800',
  };

  const icons = {
    success: <CheckCircle2 className="w-4 h-4 text-green-500 flex-shrink-0" />,
    error: <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />,
    info: <Loader2 className="w-4 h-4 text-blue-500 flex-shrink-0 animate-spin" />,
  };

  return (
    <div className={`flex items-center gap-2 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium animate-in slide-in-from-top-2 duration-200 ${styles[type]}`}>
      {icons[type]}
      {message}
    </div>
  );
}

// ─── Test run modal ───────────────────────────────────────────────────────────

function TestRunModal({ isOpen, onClose, result, isRunning }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Test Run Results" size="lg">
      {isRunning ? (
        <div className="flex flex-col items-center justify-center py-12 gap-3">
          <LoadingSpinner />
          <p className="text-sm text-gray-500">Running test workflow…</p>
        </div>
      ) : result ? (
        <div className="space-y-4">
          <div className={`flex items-center gap-2 p-3 rounded-xl border ${result.status === 'succeeded' ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
            {result.status === 'succeeded'
              ? <CheckCircle2 className="w-5 h-5 text-green-600" />
              : <AlertTriangle className="w-5 h-5 text-red-600" />
            }
            <span className={`text-sm font-semibold ${result.status === 'succeeded' ? 'text-green-800' : 'text-red-800'}`}>
              {result.error
                ? result.error
                : result.status === 'succeeded'
                  ? 'Dry run passed. Nothing was changed or sent.'
                  : 'Dry run found a problem. Nothing was changed or sent.'}
            </span>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">What each step would do</p>
            {(result.steps || []).map((n) => (
              <div key={n.nodeId} className="p-2.5 bg-gray-50 rounded-lg border border-gray-100">
                <div className="flex items-center gap-2">
                  {n.status === 'would_fail'
                    ? <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                    : <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />}
                  <span className="text-sm text-gray-700">{n.label}</span>
                </div>
                {n.error && <p className="text-xs text-red-600 mt-1 ml-5">{n.error}</p>}
                {n.output && <p className="text-xs text-gray-500 mt-1 ml-5 font-mono break-all">{JSON.stringify(n.output)}</p>}
              </div>
            ))}
            {result.samplePayload && (
              <p className="text-[11px] text-gray-400">Tested with a sample {Object.keys(result.samplePayload)[0]} record.</p>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

// ─── AutomationBuilderPage ────────────────────────────────────────────────────

export default function AutomationBuilderPage({ workflowId }) {
  const router = useRouter();
  const isNew = !workflowId;

  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [testModal, setTestModal] = useState({ open: false, result: null, running: false });
  const [logsOpen, setLogsOpen] = useState(false);
  const [aiModal, setAiModal] = useState({ open: false, prompt: '', busy: false, error: '' });
  const [meta, setMeta] = useState(null);

  useEffect(() => { getWorkflowMeta().then(setMeta).catch(() => {}); }, []);
  const canEdit = meta ? meta.canEdit : true;

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
  }, []);

  const {
    workflow,
    nodes,
    edges,
    selectedNodeId,
    selectedNode,
    isDirty,
    workflowPayload,
    setWorkflowMeta,
    addNode,
    updateNodeConfig,
    updateNodePosition,
    deleteNode,
    duplicateNode,
    setSelectedNode,
    addEdge,
    deleteEdge,
    loadWorkflow,
  } = useAutomationBuilder();

  // Load existing workflow
  useEffect(() => {
    if (!workflowId) return;
    setLoading(true);
    getWorkflow(workflowId)
      .then((wf) => {
        if (wf) loadWorkflow(wf);
        else showToast('Workflow not found', 'error');
      })
      .catch(() => showToast('Failed to load workflow', 'error'))
      .finally(() => setLoading(false));
  }, [workflowId, loadWorkflow, showToast]);

  // Save
  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      const saved = await saveWorkflow(workflowPayload);
      setWorkflowMeta({ id: saved.id });
      showToast('Workflow saved');
      if (isNew) router.replace(`/automations/${saved.id}`);
    } catch {
      showToast('Failed to save workflow', 'error');
    } finally {
      setSaving(false);
    }
  }, [workflowPayload, setWorkflowMeta, isNew, router, showToast]);

  // Test run
  const handleTest = useCallback(async () => {
    setTestModal({ open: true, result: null, running: true });
    try {
      const result = await runTestWorkflow(workflowPayload);
      setTestModal({ open: true, result, running: false });
    } catch (e) {
      setTestModal({ open: true, result: { status: 'failed', steps: [], error: e?.message || 'Test run failed.' }, running: false });
    }
  }, [workflowPayload]);

  // Publish
  const handlePublish = useCallback(async () => {
    setSaving(true);
    try {
      const wf = await saveWorkflow(workflowPayload);
      setWorkflowMeta({ id: wf.id });
      await publishWorkflow(wf.id);
      setWorkflowMeta({ status: 'active' });
      showToast('Workflow published and active');
      if (isNew) router.replace(`/automations/${wf.id}`);
    } catch (e) {
      showToast(e?.message || 'Failed to publish workflow', 'error');
    } finally {
      setSaving(false);
    }
  }, [workflowPayload, setWorkflowMeta, isNew, router, showToast]);

  // Pause (active toggle off)
  const handlePause = useCallback(async () => {
    if (!workflow.id) return;
    setSaving(true);
    try {
      await pauseWorkflow(workflow.id);
      setWorkflowMeta({ status: 'paused' });
      showToast('Workflow paused');
    } catch (e) {
      showToast(e?.message || 'Failed to pause workflow', 'error');
    } finally {
      setSaving(false);
    }
  }, [workflow.id, setWorkflowMeta, showToast]);

  // AI draft: loads into the canvas for review. Never saved or activated automatically.
  const handleGenerate = useCallback(async () => {
    if (!aiModal.prompt.trim()) return;
    setAiModal((m) => ({ ...m, busy: true, error: '' }));
    try {
      const draft = await generateWorkflowFromPrompt(aiModal.prompt);
      loadWorkflow({ ...workflow, name: draft.name || workflow.name, nodes: draft.graph.nodes, edges: draft.graph.edges });
      setWorkflowMeta({ name: draft.name || workflow.name });
      setAiModal({ open: false, prompt: '', busy: false, error: '' });
      showToast('Draft generated. Review it, then Save. It is not active.');
    } catch (e) {
      setAiModal((m) => ({ ...m, busy: false, error: e?.message || 'Could not generate a draft.' }));
    }
  }, [aiModal.prompt, workflow, loadWorkflow, setWorkflowMeta, showToast]);

  const breadcrumb = [
    { label: 'Home', href: '/' },
    { label: 'Automations', href: '/automations' },
    { label: isNew ? 'New Workflow' : (workflow.name || 'Builder') },
  ];

  if (loading) {
    return (
      <div className="p-4 md:p-6">
        <CRMPageHeader title="Automations" breadcrumb={breadcrumb} />
        <div className="flex items-center justify-center h-96">
          <LoadingSpinner />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col bg-gray-50" style={{ minHeight: 'calc(100vh - 0px)' }}>
      {/* Toast */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50">
          <Toast message={toast.message} type={toast.type} onDismiss={() => setToast(null)} />
        </div>
      )}

      {/* Header */}
      <div className="flex-shrink-0 border-b border-gray-200 bg-white shadow-sm" id="automation-builder-header">
        <CRMPageHeader
          breadcrumb={breadcrumb}
          showProfile
        >
          <div className="flex items-center gap-3 w-full">
            {/* Back */}
            <button
              onClick={() => router.push('/automations')}
              className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 transition-colors flex-shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
              Back
            </button>

            <div className="w-px h-5 bg-gray-200" />

            {/* Editable workflow name */}
            <input
              value={workflow.name}
              onChange={(e) => setWorkflowMeta({ name: e.target.value })}
              className="flex-1 min-w-0 text-sm font-semibold text-gray-900 bg-transparent border-0 border-b border-transparent hover:border-gray-300 focus:border-orange-500 focus:outline-none px-1 py-0.5 transition-colors"
              placeholder="Workflow name…"
            />

            {/* Status badge */}
            <WorkflowStatusBadge status={workflow.status} size="md" />

            {/* Dirty indicator */}
            {isDirty && !saving && (
              <span className="text-[11px] text-gray-400 flex-shrink-0">Unsaved changes</span>
            )}

            <div className="flex items-center gap-2 flex-shrink-0 ml-auto">
              {meta && !canEdit && <span className="text-[11px] text-gray-400">Read-only: only admins and managers can edit</span>}
              {meta?.aiEnabled && canEdit && (
                <Button variant="outline" size="sm" onClick={() => setAiModal({ open: true, prompt: '', busy: false, error: '' })} disabled={saving}>
                  <Sparkles className="w-3.5 h-3.5 mr-1" />
                  Draft with AI
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => setLogsOpen(true)} disabled={!workflow.id}>
                <History className="w-3.5 h-3.5 mr-1" />
                Runs
              </Button>
              {/* Save */}
              <Button
                variant="outline"
                size="sm"
                onClick={handleSave}
                disabled={saving || !canEdit}
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                ) : (
                  <Save className="w-3.5 h-3.5 mr-1" />
                )}
                Save
              </Button>

              {/* Test */}
              <Button
                variant="secondary"
                size="sm"
                onClick={handleTest}
                disabled={saving || !canEdit}
              >
                <Play className="w-3.5 h-3.5 mr-1" />
                Test
              </Button>

              {workflow.status === 'active' && (
                <Button variant="outline" size="sm" onClick={handlePause} disabled={saving || !canEdit}>
                  <Pause className="w-3.5 h-3.5 mr-1" />
                  Pause
                </Button>
              )}
              {/* Publish */}
              <Button
                variant="primary"
                size="sm"
                onClick={handlePublish}
                disabled={saving || !canEdit || (workflow.status === 'active' && !isDirty)}
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                ) : (
                  <Upload className="w-3.5 h-3.5 mr-1" />
                )}
                {workflow.status === 'active' ? (isDirty ? 'Publish changes' : 'Published') : 'Publish'}
              </Button>
            </div>
          </div>
        </CRMPageHeader>
      </div>

      {/* 3-panel builder — fills remaining viewport height */}
      <div className="flex overflow-hidden" style={{ height: 'calc(100vh - 128px)' }}>
        {/* LEFT — Node Library (280px) */}
        <div className="w-70 flex-shrink-0 overflow-hidden" style={{ width: 280 }}>
          <NodeLibrary />
        </div>

        {/* CENTER — Canvas */}
        <AutomationCanvas
          nodes={nodes}
          edges={edges}
          selectedNodeId={selectedNodeId}
          onSelectNode={setSelectedNode}
          onAddNode={addNode}
          onDeleteNode={deleteNode}
          onDuplicateNode={duplicateNode}
          onUpdateNodePosition={updateNodePosition}
          onAddEdge={addEdge}
          onDeleteEdge={deleteEdge}
        />

        {/* RIGHT — Config Panel (320px) */}
        <div className="flex-shrink-0 overflow-hidden" style={{ width: 320 }}>
          <NodeConfigPanel
            selectedNode={selectedNode}
            onUpdateConfig={updateNodeConfig}
            onClose={() => setSelectedNode(null)}
          />
        </div>
      </div>

      <Modal isOpen={logsOpen} onClose={() => setLogsOpen(false)} title="Run history" size="lg">
        {logsOpen && <ExecutionLogsPanel workflowId={workflow.id} />}
      </Modal>

      <Modal isOpen={aiModal.open} onClose={() => setAiModal((m) => ({ ...m, open: false }))} title="Draft a workflow with AI" size="md">
        <div className="space-y-3">
          <textarea
            value={aiModal.prompt}
            onChange={(e) => setAiModal((m) => ({ ...m, prompt: e.target.value }))}
            rows={4}
            maxLength={2000}
            placeholder="When a deal is won, create a project in Work and email the owner."
            className="w-full text-sm border border-gray-200 rounded-xl p-3 focus:outline-none focus:border-orange-500"
          />
          {aiModal.error && <p className="text-xs text-red-600">{aiModal.error}</p>}
          <p className="text-xs text-gray-400">Uses Fudge AI credits. The draft replaces the canvas for you to review; nothing is saved or activated.</p>
          <div className="flex justify-end">
            <Button variant="primary" size="sm" onClick={handleGenerate} disabled={aiModal.busy || !aiModal.prompt.trim()}>
              {aiModal.busy ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Sparkles className="w-3.5 h-3.5 mr-1" />}
              Generate draft
            </Button>
          </div>
        </div>
      </Modal>

      {/* Test run modal */}
      <TestRunModal
        isOpen={testModal.open}
        onClose={() => setTestModal({ open: false, result: null, running: false })}
        result={testModal.result}
        isRunning={testModal.running}
      />
    </div>
  );
}
