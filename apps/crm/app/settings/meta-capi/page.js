'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { RefreshCw, Send } from 'lucide-react';
import { Button, Card, LoadingSpinner, IS_SAAS_PLATFORM } from '@webfudge/ui';
import CRMPageHeader from '../../../components/CRMPageHeader';
import metaCapiService from '../../../lib/api/metaCapiService';
import { canManageCRM } from '../../../lib/rbac';

const inputClass =
  'w-full rounded-lg border border-line px-3 py-2 text-sm text-ink focus:border-accent-soft focus:outline-none focus:ring-2 focus:ring-orange-500/20 disabled:bg-canvas';

const BREADCRUMB = [
  { label: 'Settings', href: '/settings' },
  { label: 'Meta lead quality', href: '/settings/meta-capi' },
];

const STATUS_STYLE = {
  sent: 'bg-sage text-sage-ink',
  failed: 'bg-rose-soft text-rose-ink',
  retry: 'bg-sand-soft text-sand-ink',
  pending: 'bg-canvas text-ink-2',
};

const fmt = (v) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

function Banner({ tone, children }) {
  const cls = tone === 'error' ? 'border-rose-soft bg-rose-soft text-rose-ink' : tone === 'info' ? 'border-line bg-canvas text-ink-2' : 'border-sage bg-sage text-sage-ink';
  return (
    <div className={`rounded-lg border px-4 py-2.5 text-sm ${cls}`} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

export default function MetaCapiSettingsPage() {
  const canEdit = canManageCRM('settings');
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState({ enabled: false, pixelId: '', accessToken: '', testEventCode: '', currency: 'INR', mapping: {} });
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    try {
      const [s, e] = await Promise.all([metaCapiService.getSettings(), metaCapiService.listEvents()]);
      setSettings(s);
      setEvents(e);
      if (s) setForm({ enabled: s.enabled, pixelId: s.pixelId, accessToken: '', testEventCode: s.testEventCode, currency: s.currency, mapping: s.mapping || {} });
    } catch (err) {
      setMessage({ tone: 'error', text: err?.message || 'Could not load Meta lead-quality settings' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (IS_SAAS_PLATFORM) load();
    else setLoading(false);
  }, [load]);

  const run = async (fn, okText) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      if (okText) setMessage({ tone: 'ok', text: okText });
    } catch (err) {
      setMessage({ tone: 'error', text: err?.message || 'Something went wrong' });
    } finally {
      setBusy(false);
      load();
    }
  };

  const save = () =>
    run(async () => {
      const body = { ...form };
      if (!body.accessToken.trim()) delete body.accessToken;
      await metaCapiService.saveSettings(body);
    }, 'Saved.');

  const setMap = (key, value) => setForm((f) => ({ ...f, mapping: { ...f.mapping, [key]: value } }));

  const header = <CRMPageHeader title="Meta lead quality" subtitle="Tell Meta which leads became real customers so your ads find more of them" breadcrumb={BREADCRUMB} />;

  if (!IS_SAAS_PLATFORM) {
    return (
      <div className="p-4 md:p-6 space-y-6">
        {header}
        <Banner tone="info">Meta Conversions API feedback is not available on this deployment.</Banner>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-6">
      {header}
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
      {!canEdit ? <Banner tone="error">Only CRM admins can change these settings. You can view the event log.</Banner> : null}
      {loading ? (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      ) : !settings?.leadAdsConnected ? (
        <Banner tone="info">
          Connect Meta Lead Ads first. <Link className="font-medium text-accent underline" href="/settings/meta-lead-ads">Open Meta Lead Ads</Link>
        </Banner>
      ) : (
        <>
          <Card className="space-y-4 border border-line p-5">
            <h2 className="text-base font-semibold text-ink">Connection</h2>
            <p className="text-sm text-ink-2">
              In Meta Events Manager open your dataset, then Settings → Conversions API → generate an access token. Paste the dataset ID and token here. The token is stored encrypted and is never shown again.
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 rounded border-line text-accent" checked={form.enabled} disabled={!canEdit} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
              <span className="font-medium text-ink">Send lead-quality events to Meta</span>
            </label>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="font-medium text-ink-2">Dataset (pixel) ID</span>
                <input className={inputClass} value={form.pixelId} disabled={!canEdit} onChange={(e) => setForm({ ...form, pixelId: e.target.value })} placeholder="123456789012345" />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium text-ink-2">Access token {settings.hasToken ? '(saved — leave blank to keep)' : ''}</span>
                <input className={inputClass} type="password" autoComplete="off" value={form.accessToken} disabled={!canEdit} onChange={(e) => setForm({ ...form, accessToken: e.target.value })} placeholder={settings.hasToken ? '••••••••••••' : 'EAAB…'} />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium text-ink-2">Test event code (optional)</span>
                <input className={inputClass} value={form.testEventCode} disabled={!canEdit} onChange={(e) => setForm({ ...form, testEventCode: e.target.value })} placeholder="TEST12345" />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium text-ink-2">Currency for deal values</span>
                <input className={inputClass} value={form.currency} maxLength={3} disabled={!canEdit} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} />
              </label>
            </div>
          </Card>

          <Card className="space-y-4 border border-line p-5">
            <h2 className="text-base font-semibold text-ink">What Meta hears</h2>
            <p className="text-sm text-ink-2">Pick the Meta event name sent when a Meta lead reaches each stage. Leave blank to send nothing for that stage. Each stage is sent once per lead.</p>
            <div className="divide-y divide-line rounded-lg border border-line">
              {settings.triggers.map((t) => (
                <div key={t.key} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <span className="flex-1 text-sm text-ink">
                    {t.label}
                  </span>
                  <input className={`${inputClass} max-w-xs`} value={form.mapping[t.key] || ''} disabled={!canEdit} onChange={(e) => setMap(t.key, e.target.value)} placeholder="No event" aria-label={`Meta event for ${t.label}`} />
                </div>
              ))}
            </div>
            {canEdit ? (
              <div className="flex flex-wrap gap-2">
                <Button onClick={save} disabled={busy}>Save</Button>
                <Button variant="outline" disabled={busy || !settings.hasToken || !form.testEventCode} onClick={() => run(() => metaCapiService.sendTest(), 'Test event sent. Check Events Manager → Test events.')}>
                  <Send className="mr-2 h-4 w-4" /> Send test event
                </Button>
              </div>
            ) : null}
          </Card>

          <Card className="space-y-3 border border-line p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink">Event log</h2>
              <Button variant="outline" size="sm" onClick={load} disabled={busy}><RefreshCw className="mr-2 h-4 w-4" /> Refresh</Button>
            </div>
            {events.length === 0 ? (
              <p className="text-sm text-ink-2">Nothing sent yet. Events appear here when a Meta lead changes stage.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase text-ink-2">
                    <tr><th className="py-2 pr-3">When</th><th className="pr-3">Event</th><th className="pr-3">Lead</th><th className="pr-3">Value</th><th className="pr-3">Status</th><th /></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {events.map((e) => (
                      <tr key={e.id}>
                        <td className="py-2 pr-3 whitespace-nowrap text-ink-2">{fmt(e.sentAt || e.createdAt)}</td>
                        <td className="pr-3 font-medium text-ink">{e.eventName}{e.testMode ? ' (test)' : ''}</td>
                        <td className="pr-3">{e.leadCompanyId ? <Link className="text-accent underline" href={`/sales/lead-companies/${e.leadCompanyId}`}>#{e.leadCompanyId}</Link> : '—'}</td>
                        <td className="pr-3 text-ink-2">{e.value != null ? `${e.currency || ''} ${e.value}` : '—'}</td>
                        <td className="pr-3">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[e.status] || STATUS_STYLE.pending}`}>{e.status}</span>
                          {e.error ? <div className="mt-1 text-xs text-rose-ink">{e.error}</div> : null}
                        </td>
                        <td>{canEdit && (e.status === 'failed' || e.status === 'retry') ? <button className="text-xs font-medium text-accent underline" disabled={busy} onClick={() => run(() => metaCapiService.retry(e.id))}>Retry</button> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
