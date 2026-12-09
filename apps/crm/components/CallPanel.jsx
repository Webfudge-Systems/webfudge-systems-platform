'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Phone, PhoneIncoming, PhoneOutgoing, PhoneMissed, Ban } from 'lucide-react';
import { Button, Card, IS_SAAS_PLATFORM } from '@webfudge/ui';
import callingService, { errorMessage } from '../lib/api/callingService';
import CallCoach from './CallCoach'; // G18 (renders nothing off SaaS)

const inputClass =
  'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20';
export const when = (v) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '');
export const duration = (s) => {
  const n = Number(s) || 0;
  return n >= 60 ? `${Math.floor(n / 60)}m ${String(n % 60).padStart(2, '0')}s` : `${n}s`;
};
export const STATUS_LABEL = { initiated: 'Dialling', ringing: 'Ringing', in_progress: 'On call', completed: 'Completed', no_answer: 'No answer', busy: 'Busy', failed: 'Failed', canceled: 'Cancelled', missed: 'Missed' };
export const STATUS_TONE = {
  completed: 'bg-emerald-50 text-emerald-700',
  initiated: 'bg-sky-50 text-sky-700',
  ringing: 'bg-sky-50 text-sky-700',
  in_progress: 'bg-sky-50 text-sky-700',
  missed: 'bg-red-50 text-red-700',
  failed: 'bg-red-50 text-red-700',
};
const LIVE = ['initiated', 'ringing', 'in_progress'];

export function CallIcon({ call, className = 'h-4 w-4 shrink-0' }) {
  if (call.status === 'missed') return <PhoneMissed className={`${className} text-red-600`} aria-label="Missed" />;
  if (call.direction === 'inbound') return <PhoneIncoming className={`${className} text-emerald-600`} aria-label="Incoming" />;
  return <PhoneOutgoing className={`${className} text-orange-600`} aria-label="Outgoing" />;
}

/** Recording player + outcome form for one call. */
export function CallDetails({ call, outcomes, canEdit, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [outcome, setOutcome] = useState(call.outcome || '');
  const [notes, setNotes] = useState(call.notes || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await callingService.saveOutcome(call.id, { outcome, notes });
      setEditing(false);
      onSaved?.();
    } catch (e) {
      setError(errorMessage(e, 'Could not save'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 space-y-2">
      {call.recordingUrl ? (
        <audio controls preload="none" src={call.recordingUrl} className="h-9 w-full max-w-md" aria-label="Call recording">
          <a href={call.recordingUrl}>Download the recording</a>
        </audio>
      ) : null}
      {call.error ? <p className="text-xs text-red-600">{call.error}</p> : null}
      <CallCoach call={call} canEdit={canEdit} onChanged={onSaved} />
      {editing ? (
        <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
          <label className="block text-xs font-medium text-gray-700">
            Outcome
            <select className={`${inputClass} mt-1`} value={outcome} onChange={(e) => setOutcome(e.target.value)}>
              <option value="">Not set</option>
              {(outcomes || []).map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-gray-700">
            Notes
            <textarea className={`${inputClass} mt-1`} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What was agreed, what to do next" />
          </label>
          {outcome === 'do_not_call' ? <p className="text-xs text-amber-700">This marks the lead and contact as do-not-call. Nobody will be able to ring them from Grow.</p> : null}
          {error ? <p className="text-xs text-red-600">{error}</p> : null}
          <div className="flex gap-2">
            <Button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
            <Button variant="outline" onClick={() => setEditing(false)} disabled={busy}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
          {call.outcome ? <span className="font-medium text-gray-800">{(outcomes || []).find((o) => o.value === call.outcome)?.label || call.outcome}</span> : null}
          {call.notes ? <span className="whitespace-pre-wrap">{call.notes}</span> : null}
          {canEdit && !LIVE.includes(call.status) ? (
            <button type="button" className="font-medium text-orange-600 hover:underline" onClick={() => setEditing(true)}>
              {call.outcome || call.notes ? 'Edit outcome' : 'Log outcome'}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}

/**
 * G17: click-to-call + the calls on a lead, contact or deal, with recording playback and the outcome form.
 * SaaS only. Pass the record it sits on; `doNotCall` is that record's current flag.
 */
export default function CallPanel({ leadId, contactId, dealId, canEdit, doNotCall = false, label = 'this record' }) {
  const [settings, setSettings] = useState(null);
  const [calls, setCalls] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [dnc, setDnc] = useState(!!doNotCall);
  const target = dealId ? { dealId } : contactId ? { contactId } : { leadCompanyId: leadId };
  const recordKey = dealId ? `d${dealId}` : contactId ? `c${contactId}` : `l${leadId}`;

  useEffect(() => setDnc(!!doNotCall), [doNotCall]);

  const load = useCallback(async () => {
    if (!IS_SAAS_PLATFORM || !(leadId || contactId || dealId)) return;
    try {
      const [s, c] = await Promise.all([callingService.settings(), callingService.calls({ ...(dealId ? { dealId } : contactId ? { contactId } : { leadCompanyId: leadId }), pageSize: 20 })]);
      setSettings(s);
      setCalls(c.calls);
    } catch {
      /* no access: the panel stays empty */
    }
  }, [leadId, contactId, dealId]);

  useEffect(() => {
    load();
  }, [load, recordKey]);

  // Keep a live call fresh until the provider reports it finished.
  const live = calls.some((c) => LIVE.includes(c.status));
  useEffect(() => {
    if (!live) return undefined;
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [live, load]);

  if (!IS_SAAS_PLATFORM || !(leadId || contactId || dealId)) return null;

  const call = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await callingService.call(target);
      setMessage({ tone: 'ok', text: `Calling your phone${settings?.myPhone ? ` (${settings.myPhone})` : ''}. Pick up and we connect ${label}.` });
      load();
    } catch (e) {
      setMessage({ tone: 'error', text: errorMessage(e, 'Could not start the call') });
    } finally {
      setBusy(false);
    }
  };

  const toggleDnc = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await callingService.setDoNotCall({ ...(contactId ? { contactId } : { leadCompanyId: leadId }), value: !dnc });
      setDnc(!!r?.doNotCall);
    } catch (e) {
      setMessage({ tone: 'error', text: errorMessage(e, 'Could not update') });
    } finally {
      setBusy(false);
    }
  };

  const ready = settings?.enabled && settings?.myPhone;

  return (
    <Card variant="elevated" className="rounded-xl">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">Calls</h2>
          <p className="mt-1 text-sm text-gray-500">Calls with {label}, logged with duration and recording.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && !dealId ? (
            <Button variant="outline" onClick={toggleDnc} disabled={busy}>
              <Ban className="mr-1 h-4 w-4" aria-hidden />
              {dnc ? 'Allow calls again' : 'Do not call'}
            </Button>
          ) : null}
          {canEdit ? (
            <Button onClick={call} disabled={busy || !ready || dnc}>
              <Phone className="mr-1 h-4 w-4" aria-hidden />
              {busy ? 'Starting…' : 'Call'}
            </Button>
          ) : null}
        </div>
      </div>
      {dnc ? <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Marked do-not-call. Calling is switched off for this record.</p> : null}
      {settings && !settings.enabled ? (
        <p className="mb-3 text-sm text-gray-600">
          Calling is not set up yet.{' '}
          {settings.canManage ? (
            <Link href="/settings/calling" className="font-medium text-orange-600 hover:underline">Connect Exotel or Knowlarity</Link>
          ) : (
            'Ask an admin to turn it on in Settings.'
          )}
        </p>
      ) : null}
      {settings?.enabled && !settings.myPhone ? (
        <p className="mb-3 text-sm text-gray-600">
          Add the phone that should ring first.{' '}
          <Link href="/settings/calling" className="font-medium text-orange-600 hover:underline">Set my number</Link>
        </p>
      ) : null}
      {message ? <p className={`mb-3 text-sm ${message.tone === 'ok' ? 'text-emerald-700' : 'text-red-600'}`} role="status">{message.text}</p> : null}
      {calls.length ? (
        <ul className="divide-y divide-gray-100">
          {calls.map((c) => (
            <li key={c.id} className="py-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5"><CallIcon call={c} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-900">
                    {c.direction === 'inbound' ? 'Incoming' : 'Outgoing'}
                    {c.status === 'completed' ? ` · ${duration(c.durationSec)}` : ''}
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[c.status] || 'bg-gray-100 text-gray-700'}`}>{STATUS_LABEL[c.status] || c.status}</span>
                  </p>
                  <p className="text-xs text-gray-500">{when(c.startedAt)}{c.agent ? ` · ${c.agent.name}` : ''}</p>
                  <CallDetails call={c} outcomes={settings?.outcomes} canEdit={canEdit} onSaved={load} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : settings ? (
        <p className="text-sm text-gray-500">No calls yet.</p>
      ) : null}
    </Card>
  );
}
