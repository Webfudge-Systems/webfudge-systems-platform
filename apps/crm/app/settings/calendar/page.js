'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Link2, RefreshCw, Unplug } from 'lucide-react';
import { Button, Card, LoadingSpinner, IS_SAAS_PLATFORM } from '@webfudge/ui';
import CRMPageHeader from '../../../components/CRMPageHeader';
import calendarService from '../../../lib/api/calendarService';

const PROVIDER_LABEL = { google: 'Google Calendar', microsoft: 'Outlook calendar' };
const MESSAGES = {
  connected: { tone: 'ok', text: 'Calendar connected. Your meetings with leads now sync both ways, and your busy time blocks your booking page.' },
  denied: { tone: 'error', text: 'The connection was cancelled. Nothing was changed.' },
  cancelled: { tone: 'error', text: 'The connection was cancelled. Nothing was changed.' },
  expired: { tone: 'error', text: 'The connect link expired. Try again.' },
  no_refresh: { tone: 'error', text: 'The provider did not allow offline access. Remove Grow from your account permissions and connect again.' },
  exchange_failed: { tone: 'error', text: 'The provider did not accept the connection. Try again and allow every permission.' },
  not_configured: { tone: 'error', text: 'Calendar sync is not set up on this server yet.' },
  not_member: { tone: 'error', text: 'You are not a member of that organization.' },
  no_access: { tone: 'error', text: 'Your organization does not have access to Fudge Grow right now.' },
};
const BREADCRUMB = [{ label: 'Settings', href: '/settings' }, { label: 'Calendar', href: '/settings/calendar' }];

function Toggle({ checked, onChange, disabled, label, hint }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm">
      <input type="checkbox" className="mt-1" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="font-medium text-gray-900">{label}</span>
        <span className="block text-xs text-gray-500">{hint}</span>
      </span>
    </label>
  );
}

export default function CalendarSettingsPage() {
  const [status, setStatus] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => setStatus(await calendarService.status()), []);

  useEffect(() => {
    if (!IS_SAAS_PLATFORM) return;
    const r = new URLSearchParams(window.location.search).get('calendar');
    if (r) {
      setMessage(MESSAGES[r] || MESSAGES.exchange_failed);
      window.history.replaceState(null, '', window.location.pathname);
    }
    load().catch((e) => setMessage({ tone: 'error', text: e?.message || 'Could not load calendar settings' }));
  }, [load]);

  const run = async (fn) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setMessage({ tone: 'error', text: e?.response?.data?.error?.message || e?.message || 'Something went wrong' });
    } finally {
      setBusy(false);
    }
  };
  const connect = (p) => run(async () => { const url = await calendarService.connectUrl(p); if (url) window.location.assign(url); });

  if (!IS_SAAS_PLATFORM) return null;
  return (
    <div className="space-y-6">
      <CRMPageHeader title="Calendar" subtitle="Connect Google Calendar or Outlook so meetings with your leads stay in step and your booking page only offers times you are free." breadcrumb={BREADCRUMB} />
      {message ? (
        <div className={`rounded-lg border px-4 py-2.5 text-sm ${message.tone === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`} role={message.tone === 'error' ? 'alert' : 'status'}>
          {message.text}
        </div>
      ) : null}
      {!status ? (
        <div className="flex justify-center py-10"><LoadingSpinner /></div>
      ) : (
        <>
          <Card className="space-y-4 border border-gray-200 p-5">
            <h2 className="text-base font-semibold text-gray-900">Your calendar</h2>
            <p className="text-sm text-gray-600">
              Only calendar events that include a lead or contact from Grow are saved as meetings. Everything else on your calendar is ignored, and only busy/free times are read for your booking page. Each person connects their own calendar.
            </p>
            {status.accounts.map((a) => (
              <div key={a.id} className="space-y-3 rounded-lg border border-gray-200 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-gray-900">{PROVIDER_LABEL[a.provider]} · {a.email}</p>
                    <p className="text-xs text-gray-500">
                      {a.status === 'reconnect' ? 'Needs reconnecting' : a.lastSyncAt ? `Last synced ${new Date(a.lastSyncAt).toLocaleString('en-IN')}` : 'Not synced yet'} · {a.eventsPulled} brought in · {a.eventsPushed} sent out
                    </p>
                    {a.lastError ? <p className="text-xs text-red-600">{a.lastError}</p> : null}
                  </div>
                  <div className="flex gap-2">
                    {a.status === 'reconnect' ? (
                      <Button onClick={() => connect(a.provider)} disabled={busy}><Link2 className="mr-1 h-4 w-4" aria-hidden />Reconnect</Button>
                    ) : (
                      <Button variant="outline" disabled={busy} onClick={() => run(async () => { const r = await calendarService.syncNow(); setMessage({ tone: 'ok', text: `Synced: ${r?.pulled ?? 0} brought in, ${r?.pushed ?? 0} sent out.` }); await load(); })}>
                        <RefreshCw className="mr-1 h-4 w-4" aria-hidden />Sync now
                      </Button>
                    )}
                    <Button variant="outline" disabled={busy} onClick={() => run(async () => { await calendarService.disconnect(a.id); await load(); })}>
                      <Unplug className="mr-1 h-4 w-4" aria-hidden />Disconnect
                    </Button>
                  </div>
                </div>
                <Toggle checked={a.pushMeetings} disabled={busy} label="Send my Grow meetings to this calendar" hint="New and changed meetings you own appear as events; cancelling one removes the event." onChange={(v) => run(async () => { await calendarService.updateAccount(a.id, { pushMeetings: v }); await load(); })} />
                <Toggle checked={a.checkBusy} disabled={busy} label="Block my booking page when I am busy here" hint="Times that are busy on this calendar are not offered to people booking you." onChange={(v) => run(async () => { await calendarService.updateAccount(a.id, { checkBusy: v }); await load(); })} />
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {status.providers.map((p) => (
                <Button key={p.provider} variant="outline" disabled={busy || !p.configured} onClick={() => connect(p.provider)} title={p.configured ? '' : 'Not set up on this server yet'}>
                  <Link2 className="mr-1 h-4 w-4" aria-hidden />Connect {PROVIDER_LABEL[p.provider]}
                </Button>
              ))}
            </div>
            <p className="text-xs text-gray-500">
              Set your weekly hours, meeting length and buffer on your{' '}
              <Link href="/meetings/booking-page" className="font-medium text-orange-600 hover:underline">booking page</Link>.
            </p>
          </Card>
        </>
      )}
    </div>
  );
}
