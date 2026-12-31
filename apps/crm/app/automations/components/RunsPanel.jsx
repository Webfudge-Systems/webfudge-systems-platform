'use client';

import { useCallback, useEffect, useState } from 'react';
import { History, RefreshCw, RotateCcw } from 'lucide-react';
import { Badge, Button, EmptyState, FlowPanel, InlineNotice, ListSkeleton } from '@webfudge/ui';
import { getRun, getRuns, retryRun } from '../services/automationService';

const STATUS = {
  succeeded: ['success', 'Done'], failed: ['danger', 'Failed'], queued: ['default', 'Queued'], running: ['info', 'Running'], waiting: ['info', 'Waiting'], cancelled: ['default', 'Stopped'],
};
const when = (iso) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** What really happened, newest first. Picking a run draws its path on the canvas. */
export default function RunsPanel({ workflowId, events = {}, canEdit, onShow, onClose }) {
  const [runs, setRuns] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const [retrying, setRetrying] = useState(null);

  const load = useCallback(async () => {
    try {
      setError('');
      setRuns(workflowId ? await getRuns(workflowId) : []);
    } catch (e) {
      setRuns((r) => r || []);
      setError(e?.message || 'Could not load the history.');
    }
  }, [workflowId]);
  useEffect(() => { load(); }, [load]);

  const open = async (run) => {
    if (openId === run.id) {
      setOpenId(null);
      onShow(null);
      return;
    }
    setOpenId(run.id);
    try {
      onShow(await getRun(run.id));
    } catch (e) {
      setError(e?.message || 'Could not open this run.');
    }
  };
  const retry = async (id) => {
    setRetrying(id);
    try {
      await retryRun(id);
      await load();
    } catch (e) {
      setError(e?.message || 'Could not run it again.');
    } finally {
      setRetrying(null);
    }
  };

  return (
    <FlowPanel icon={History} title="History" subtitle="Pick a run to see its path" onClose={onClose} footer={runs?.length ? <Button variant="ghost" size="sm" onClick={load}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh</Button> : null} className="!px-2">
      {error ? <InlineNotice tone="error" className="mx-2 mb-3">{error}</InlineNotice> : null}
      {runs === null ? <ListSkeleton rows={5} label="Loading history" /> : null}
      {runs && !runs.length ? <EmptyState icon={History} title="No runs yet" description="Every time this automation starts, it shows up here with what each step did." /> : null}
      <ul className="fudge-rows space-y-1">
        {(runs || []).map((r) => {
          const [tone, label] = STATUS[r.status] || ['default', r.status];
          return (
            <li key={r.id} className={`rounded-ctl transition-colors ${openId === r.id ? 'bg-canvas' : 'hover:bg-canvas/60'}`}>
              <button type="button" aria-pressed={openId === r.id} onClick={() => open(r)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-ink">{events[r.event] || r.event}</span>
                  <span className="block text-xs text-ink-2">{when(r.createdAt)}</span>
                </span>
                <Badge variant={tone}>{label}</Badge>
              </button>
              {r.status === 'failed' ? (
                <div className="flex items-start gap-2 px-3 pb-2.5">
                  <p className="min-w-0 flex-1 text-xs leading-relaxed text-rose-ink">{r.lastError}</p>
                  {canEdit ? <Button variant="ghost" size="sm" className="shrink-0" loading={retrying === r.id} onClick={() => retry(r.id)}><RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Try again</Button> : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </FlowPanel>
  );
}
