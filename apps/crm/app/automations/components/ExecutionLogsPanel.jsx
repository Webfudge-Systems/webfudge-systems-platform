'use client';

/**
 * ExecutionLogsPanel: real run history from the workflow engine (P6).
 * Lists runs for a workflow, expands one to show each step's status, output and error, and retries failed runs.
 */

import { Spinner } from '@webfudge/ui';
import { useCallback, useEffect, useState } from 'react';
import { Activity, CheckCircle2, AlertTriangle, Clock, RefreshCw, RotateCcw } from 'lucide-react';
import { getRuns, getRun, retryRun } from '../services/automationService';

const TONE = {
  succeeded: 'text-sage-ink bg-sage border-sage',
  failed: 'text-rose-ink bg-rose-soft border-rose-soft',
  queued: 'text-sand-ink bg-sand-soft border-sand-soft',
  running: 'text-sky-ink bg-sky-soft border-sky-soft',
  waiting: 'text-sky-ink bg-sky-soft border-sky-soft',
};

function StepIcon({ status }) {
  if (status === 'succeeded') return <CheckCircle2 className="w-3.5 h-3.5 text-sage-ink flex-shrink-0" />;
  if (status === 'failed') return <AlertTriangle className="w-3.5 h-3.5 text-rose-ink flex-shrink-0" />;
  return <Clock className="w-3.5 h-3.5 text-sky-ink flex-shrink-0" />;
}

export default function ExecutionLogsPanel({ workflowId }) {
  const [runs, setRuns] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!workflowId) return setRuns([]);
    try {
      setError('');
      setRuns(await getRuns(workflowId));
    } catch (e) {
      setError(e?.message || 'Could not load run history.');
    }
  }, [workflowId]);

  useEffect(() => { load(); }, [load]);

  const toggle = async (id) => {
    if (openId === id) return setOpenId(null);
    setOpenId(id);
    setDetail(null);
    try { setDetail(await getRun(id)); } catch (e) { setError(e?.message || 'Could not load the run.'); }
  };

  const retry = async (id) => {
    setBusy(true);
    try { await retryRun(id); await load(); } catch (e) { setError(e?.message || 'Retry failed.'); } finally { setBusy(false); }
  };

  if (!workflowId) {
    return <p className="text-sm text-ink-2 py-8 text-center">Save the workflow to see its run history.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-ink-2">Newest first. Failed steps keep their error here.</p>
        <button onClick={load} className="text-xs text-ink-2 hover:text-ink flex items-center gap-1"><RefreshCw className="w-3 h-3" />Refresh</button>
      </div>
      {error && <p className="text-xs text-rose-ink">{error}</p>}
      {runs === null && <div className="flex justify-center py-8"><Spinner className="w-5 h-5 text-ink-3" /></div>}
      {runs && !runs.length && (
        <div className="flex flex-col items-center py-10 text-center">
          <Activity className="w-5 h-5 text-ink-3 mb-2" />
          <p className="text-sm font-medium text-ink-2">No runs yet</p>
          <p className="text-xs text-ink-3 mt-1">Runs appear here when the workflow is active and its trigger event happens.</p>
        </div>
      )}
      {(runs || []).map((r) => (
        <div key={r.id} className="border border-line rounded-card overflow-hidden">
          <button onClick={() => toggle(r.id)} className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-canvas">
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${TONE[r.status] || ''}`}>{r.status}</span>
            <span className="text-sm text-ink flex-1 truncate">#{r.id} · {r.event} · v{r.version}</span>
            <span className="text-xs text-ink-3">{r.attempt}/{r.maxAttempts} tries · {new Date(r.createdAt).toLocaleString()}</span>
          </button>
          {r.lastError && <p className="px-3 pb-2 text-xs text-rose-ink">{r.lastError}</p>}
          {openId === r.id && (
            <div className="border-t border-line bg-canvas px-3 py-2 space-y-1.5">
              {!detail && <Spinner className="w-4 h-4 text-ink-3" />}
              {detail?.steps?.map((s) => (
                <div key={s.id} className="text-xs">
                  <div className="flex items-center gap-2">
                    <StepIcon status={s.status} />
                    <span className="font-medium text-ink-2">{s.label}</span>
                    <span className="text-ink-3">{s.status}{s.attempt > 1 ? ` · attempt ${s.attempt}` : ''}{s.durationMs != null ? ` · ${s.durationMs}ms` : ''}</span>
                  </div>
                  {s.error && <p className="ml-5 text-rose-ink">{s.error}{s.errorCode ? ` (${s.errorCode})` : ''}</p>}
                  {s.output && Object.keys(s.output).length > 0 && <p className="ml-5 text-ink-2 font-mono break-all">{JSON.stringify(s.output)}</p>}
                </div>
              ))}
              {detail && !detail.steps?.length && <p className="text-xs text-ink-3">No steps ran yet.</p>}
              {r.status === 'failed' && (
                <button disabled={busy} onClick={() => retry(r.id)} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent">
                  <RotateCcw className="w-3 h-3" />Retry this run
                </button>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
