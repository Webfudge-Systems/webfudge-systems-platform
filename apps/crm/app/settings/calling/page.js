'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Card, LoadingSpinner, IS_SAAS_PLATFORM } from '@webfudge/ui';
import CRMPageHeader from '../../../components/CRMPageHeader';
import callingService, { errorMessage } from '../../../lib/api/callingService';

const inputClass =
  'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20';
const BREADCRUMB = [{ label: 'Settings', href: '/settings' }, { label: 'Calling', href: '/settings/calling' }];

/** G17: Exotel / Knowlarity connection, calling number, and each person's own phone. SaaS only. */
export default function CallingSettingsPage() {
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ provider: 'exotel', credentials: {}, virtualNumber: '', recordCalls: true, missedCallToLead: true, enabled: false });
  const [myPhone, setMyPhone] = useState('');
  const [agentDrafts, setAgentDrafts] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const s = await callingService.settings();
    setData(s);
    setMyPhone(s?.myPhone || '');
    if (s?.config) {
      setForm({ provider: s.config.provider, credentials: {}, virtualNumber: s.config.virtualNumber || '', recordCalls: s.config.recordCalls, missedCallToLead: s.config.missedCallToLead, enabled: s.config.enabled });
    }
  }, []);

  useEffect(() => {
    if (!IS_SAAS_PLATFORM) return;
    load().catch((e) => setMessage({ tone: 'error', text: errorMessage(e, 'Could not load calling settings') }));
  }, [load]);

  const run = async (fn, ok) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      if (ok) setMessage({ tone: 'ok', text: ok });
      await load();
    } catch (e) {
      setMessage({ tone: 'error', text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  if (!IS_SAAS_PLATFORM) return null;
  const provider = data?.providers?.find((p) => p.name === form.provider);
  const masked = data?.config && data.config.provider === form.provider ? data.config.credentials : {};

  return (
    <div className="space-y-6">
      <CRMPageHeader title="Calling" subtitle="Call leads from Grow. We ring your phone first, then connect the customer, and log the call with its recording." breadcrumb={BREADCRUMB} />
      {message ? (
        <div className={`rounded-lg border px-4 py-2.5 text-sm ${message.tone === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`} role={message.tone === 'error' ? 'alert' : 'status'}>
          {message.text}
        </div>
      ) : null}
      {!data ? (
        <div className="flex justify-center py-10"><LoadingSpinner /></div>
      ) : (
        <>
          <Card className="space-y-3 border border-gray-200 p-5">
            <h2 className="text-base font-semibold text-gray-900">Your phone</h2>
            <p className="text-sm text-gray-600">When you press Call on a lead, this number rings first. Use a mobile or desk number you answer.</p>
            <div className="flex flex-wrap gap-2">
              <input className={`${inputClass} max-w-xs`} placeholder="+91 98765 43210" value={myPhone} onChange={(e) => setMyPhone(e.target.value)} aria-label="Your phone number" />
              <Button disabled={busy} onClick={() => run(() => callingService.saveAgent({ phone: myPhone }), 'Your number is saved.')}>Save</Button>
            </div>
          </Card>

          {data.canManage ? (
            <>
              <Card className="space-y-4 border border-gray-200 p-5">
                <h2 className="text-base font-semibold text-gray-900">Telephony provider</h2>
                <label className="block text-sm font-medium text-gray-700">
                  Provider
                  <select className={`${inputClass} mt-1 max-w-xs`} value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value, credentials: {} })}>
                    {data.providers.map((p) => <option key={p.name} value={p.name}>{p.label}</option>)}
                  </select>
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {provider?.fields.map((f) => (
                    <label key={f.name} className="block text-sm font-medium text-gray-700">
                      {f.label}{f.optional ? ' (optional)' : ''}
                      <input
                        className={`${inputClass} mt-1`}
                        type={f.secret ? 'password' : 'text'}
                        autoComplete="off"
                        placeholder={masked[f.name] ? `${masked[f.name]}  (leave blank to keep)` : f.hint || ''}
                        value={form.credentials[f.name] || ''}
                        onChange={(e) => setForm({ ...form, credentials: { ...form.credentials, [f.name]: e.target.value } })}
                      />
                    </label>
                  ))}
                  <label className="block text-sm font-medium text-gray-700">
                    Calling number (caller ID shown to customers)
                    <input className={`${inputClass} mt-1`} placeholder="+91 80 4711 2233" value={form.virtualNumber} onChange={(e) => setForm({ ...form, virtualNumber: e.target.value })} />
                  </label>
                </div>
                <div className="space-y-2 text-sm text-gray-700">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={form.recordCalls} onChange={(e) => setForm({ ...form, recordCalls: e.target.checked })} /> Record calls. Tell customers the call may be recorded.</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={form.missedCallToLead} onChange={(e) => setForm({ ...form, missedCallToLead: e.target.checked })} /> Turn a missed call from an unknown number into a lead</label>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> Calling is on for my team</label>
                </div>
                <div className="flex justify-end">
                  <Button disabled={busy} onClick={() => run(() => callingService.saveSettings({ provider: form.provider, credentials: form.credentials, virtualNumber: form.virtualNumber, recordCalls: form.recordCalls, missedCallToLead: form.missedCallToLead, enabled: form.enabled }), 'Calling settings saved.')}>Save settings</Button>
                </div>
              </Card>

              {data.config?.webhookUrl ? (
                <Card className="space-y-2 border border-gray-200 p-5">
                  <h2 className="text-base font-semibold text-gray-900">Callback URL</h2>
                  <p className="text-sm text-gray-600">Paste this in your provider as the call status / passthru callback so calls, durations and recordings reach Grow. It contains a secret: do not share it.</p>
                  <input className={`${inputClass} font-mono text-xs`} readOnly value={data.config.webhookUrl} onFocus={(e) => e.target.select()} aria-label="Callback URL" />
                  <Button variant="outline" disabled={busy} onClick={() => run(() => callingService.saveSettings({ provider: form.provider, rotateToken: true }), 'New callback URL created. Update it in your provider.')}>Create a new URL</Button>
                </Card>
              ) : null}

              <Card className="space-y-3 border border-gray-200 p-5">
                <h2 className="text-base font-semibold text-gray-900">Team phones</h2>
                {data.agents.map((a) => (
                  <div key={a.userId} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="w-48 truncate font-medium text-gray-900">{a.name}</span>
                    <input className={`${inputClass} max-w-xs`} placeholder="Not set" value={agentDrafts[a.userId] ?? a.phone} onChange={(e) => setAgentDrafts({ ...agentDrafts, [a.userId]: e.target.value })} aria-label={`Phone for ${a.name}`} />
                    <Button variant="outline" disabled={busy || agentDrafts[a.userId] === undefined} onClick={() => run(() => callingService.saveAgent({ userId: a.userId, phone: agentDrafts[a.userId] }), `${a.name}'s number is saved.`)}>Save</Button>
                  </div>
                ))}
              </Card>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
