'use client';

/**
 * ExecutionLogsPanel: real run history from the workflow engine (P6).
 * Lists runs for a workflow, expands one to show each step's status, output and error, and retries failed runs.
 */

import { useCallback, useEffect, useState } from 'react';
import { Activity, CheckCircle2, AlertTriangle, Clock, Loader2, RefreshCw, RotateCcw } from 'lucide-react';
import { getRuns, getRun, retryRun } from '../services/automationService';

const TONE = {
  succeeded: 'text-green-700 bg-green-50 border-green-200',
  failed: 'text-red-700 bg-red-50 border-red-200',
  queued: 'text-amber-700 bg-amber-50 border-amber-200',
  running: 'text-blue-700 bg-blue-50 border-blue-200',
  waiting: 'text-blue-700 bg-blue-50 border-blue-200',
};

function StepIcon({ status }) {
  if (status === 'succeeded') return <CheckCircle2 className="w-3.5 h-3.5 text-green-500 flex-shrink-0" />;
  if (status === 'failed') return <AlertTriangle className="w-3.5 h-3.5 text-red-500 flex-shrink-0" />;
  return <Clock className="w-3.5 h-3.5 text-blue-400 flex-shrink-0" />;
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
    return <p className="text-sm text-gray-500 py-8 text-center">Save the workflow to see its run history.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-500">Newest first. Failed steps keep their error here.</p>
        <button onClick={load} className="text-xs text-gray-500 hover:text-gray-900 flex items-center gap-1"><RefreshCw className="w-3 h-3" />Refresh</button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {runs === null && <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-gray-400" /></div>}
      {runs && !runs.length && (
        <div className="flex flex-col items-center py-10 text-center">
          <Activity className="w-5 h-5 text-gray-300 mb-2" />
          <p className="text-sm font-medium text-gray-500">No runs yet</p>
          <p className="text-xs text-gray-400 mt-1">Runs appear here when the workflow is active and its trigger event happens.</p>
        </div>
      )}
      {(runs || []).map((r) => (
        <div key={r.id} className="border border-gray-200 rounded-xl overflow-hidden">
          <button onClick={() => toggle(r.id)} className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-gray-50">
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${TONE[r.status] || ''}`}>{r.status}</span>
            <span className="text-sm text-gray-800 flex-1 truncate">#{r.id} · {r.event} · v{r.version}</span>
            <span className="text-xs text-gray-400">{r.attempt}/{r.maxAttempts} tries · {new Date(r.createdAt).toLocaleString()}</span>
          </button>
          {r.lastError && <p className="px-3 pb-2 text-xs text-red-600">{r.lastError}</p>}
          {openId === r.id && (
            <div className="border-t border-gray-100 bg-gray-50 px-3 py-2 space-y-1.5">
              {!detail && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
              {detail?.steps?.map((s) => (
                <div key={s.id} className="text-xs">
                  <div className="flex items-center gap-2">
                    <StepIcon status={s.status} />
                    <span className="font-medium text-gray-700">{s.label}</span>
                    <span className="text-gray-400">{s.status}{s.attempt > 1 ? ` · attempt ${s.attempt}` : ''}{s.durationMs != null ? ` · ${s.durationMs}ms` : ''}</span>
                  </div>
                  {s.error && <p className="ml-5 text-red-600">{s.error}{s.errorCode ? ` (${s.errorCode})` : ''}</p>}
                  {s.output && Object.keys(s.output).length > 0 && <p className="ml-5 text-gray-500 font-mono break-all">{JSON.stringify(s.output)}</p>}
                </div>
              ))}
              {detail && !detail.steps?.length && <p className="text-xs text-gray-400">No steps ran yet.</p>}
              {r.status === 'failed' && (
                <button disabled={busy} onClick={() => retry(r.id)} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-orange-600 hover:text-orange-700">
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
