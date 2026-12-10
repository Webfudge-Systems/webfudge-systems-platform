'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Card, IS_SAAS_PLATFORM, planErrorDetails } from '@webfudge/ui';
import sdrService, { STATUS_LABELS, REASON_LABELS } from '../lib/api/sdrService';

const ACTIVE = ['scheduled', 'waiting_approval', 'awaiting_reply', 'qualifying', 'booking'];

/** G12: what the AI SDR is doing on this lead, with approve / stop / start, and its events (the chat itself is in the WhatsApp panel). SaaS only. */
export default function LeadSdrPanel({ leadId, canEdit }) {
  const [view, setView] = useState(null);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    if (!leadId) return;
    try {
      const [v, s] = await Promise.all([sdrService.forLead(leadId), sdrService.getSettings()]);
      setView(v?.data || null);
      setEnabled(Boolean(s?.data?.enabled));
    } catch {
      setView(null); // no access: the panel stays hidden
    }
  }, [leadId]);

  useEffect(() => {
    load();
  }, [load]);

  if (!IS_SAAS_PLATFORM || !leadId || !view) return null;
  const run = view.run;
  if (!run && !enabled && !canEdit) return null;

  async function act(fn, done) {
    setBusy(true);
    setMsg('');
    try {
      await fn();
      setMsg(done);
      await load();
    } catch (e) {
      setMsg(planErrorDetails(e)?.message || e.message);
    } finally {
      setBusy(false);
    }
  }

  const answers = run ? Object.entries(run.answers || {}) : [];
  return (
    <Card variant="elevated" className="rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-900">AI SDR</h3>
        <Link href="/settings/ai-sdr" className="text-xs text-orange-600 hover:underline">Settings</Link>
      </div>
      {!run && <p className="text-xs text-gray-500">The AI SDR has not contacted this lead.{!enabled && ' It is turned off in settings.'}</p>}
      {run && (
        <div className="text-xs text-gray-700 space-y-1">
          <p className="font-medium text-gray-900">
            {STATUS_LABELS[run.status] || run.status}
            {run.reason && ['handed_off', 'stopped', 'skipped', 'failed'].includes(run.status) ? `: ${REASON_LABELS[run.reason] || run.reason}` : ''}
          </p>
          {run.firstReplyMs != null && <p className="text-gray-500">First WhatsApp message {Math.round(run.firstReplyMs / 1000)}s after the lead arrived.</p>}
          {run.score && <p>Score {run.score.score}/100 ({run.score.label})</p>}
          {answers.length > 0 && (
            <ul className="list-disc pl-4 text-gray-600">
              {answers.map(([k, a]) => <li key={k}><span className="font-medium">{k}</span>: {a.value}</li>)}
            </ul>
          )}
          {run.pending && (
            <div className="rounded-lg bg-amber-50 p-2 text-amber-900">
              <p className="font-medium">Waiting for your approval</p>
              <p className="mt-1 whitespace-pre-wrap">{run.pending.text || 'The opening template message'}</p>
            </div>
          )}
        </div>
      )}
      {canEdit && (
        <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-3">
          {run?.status === 'waiting_approval' && (
            <>
              <Button size="sm" disabled={busy} onClick={() => act(() => sdrService.approve(run.id), 'Approved and sent.')}>Approve and send</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => sdrService.reject(run.id), 'Rejected. The chat is yours now.')}>Reject</Button>
            </>
          )}
          {run && ACTIVE.includes(run.status) && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => sdrService.stop(run.id), 'Stopped.')}>Stop the AI SDR</Button>
          )}
          {(!run || !ACTIVE.includes(run.status)) && enabled && (
            <Button size="sm" disabled={busy} onClick={() => act(() => sdrService.start(leadId), 'Started.')}>{run ? 'Run again' : 'Start the AI SDR'}</Button>
          )}
        </div>
      )}
      {msg && <p className="text-xs text-gray-600">{msg}</p>}
      {view.events?.length > 0 && (
        <ul className="space-y-1 border-t border-gray-100 pt-3 text-xs text-gray-600">
          {view.events.slice(0, 8).map((e) => (
            <li key={e.id}>{e.summary.replace(/^AI SDR: /, '')} <span className="text-gray-400">{new Date(e.at).toLocaleString()}</span></li>
          ))}
        </ul>
      )}
    </Card>
  );
}
