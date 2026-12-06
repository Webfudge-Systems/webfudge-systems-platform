'use client';

import { useCallback, useEffect, useState } from 'react';
import { Link2, RefreshCw, Trash2, Unplug } from 'lucide-react';
import { Button, Card, LoadingSpinner, IS_SAAS_PLATFORM } from '@webfudge/ui';
import CRMPageHeader from '../../../components/CRMPageHeader';
import emailService from '../../../lib/api/emailService';

const inputClass =
  'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20';
const PROVIDER_LABEL = { google: 'Gmail', microsoft: 'Outlook' };
const MESSAGES = {
  connected: { tone: 'ok', text: 'Mailbox connected. New emails with your leads will appear on their timeline.' },
  denied: { tone: 'error', text: 'The connection was cancelled. Nothing was changed.' },
  cancelled: { tone: 'error', text: 'The connection was cancelled. Nothing was changed.' },
  expired: { tone: 'error', text: 'The connect link expired. Try again.' },
  no_refresh: { tone: 'error', text: 'The provider did not allow offline access. Remove Grow from your account permissions and connect again.' },
  exchange_failed: { tone: 'error', text: 'The provider did not accept the connection. Try again and allow every permission.' },
  not_configured: { tone: 'error', text: 'Email sync is not set up on this server yet.' },
};
const BREADCRUMB = [{ label: 'Settings', href: '/settings' }, { label: 'Email', href: '/settings/email' }];

export default function EmailSettingsPage() {
  const [status, setStatus] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [draft, setDraft] = useState({ id: null, name: '', subject: '', body: '' });
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [s, t] = await Promise.all([emailService.status(), emailService.templates()]);
    setStatus(s);
    setTemplates(t);
  }, []);

  useEffect(() => {
    if (!IS_SAAS_PLATFORM) return;
    const r = new URLSearchParams(window.location.search).get('email');
    if (r) {
      setMessage(MESSAGES[r] || MESSAGES.exchange_failed);
      window.history.replaceState(null, '', window.location.pathname);
    }
    load().catch((e) => setMessage({ tone: 'error', text: e?.message || 'Could not load email settings' }));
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
  const connect = (p) => run(async () => { const url = await emailService.connectUrl(p); if (url) window.location.assign(url); });
  const saveTemplate = () =>
    run(async () => {
      const body = { name: draft.name, subject: draft.subject, body: draft.body };
      if (draft.id) await emailService.updateTemplate(draft.id, body);
      else await emailService.createTemplate(body);
      setDraft({ id: null, name: '', subject: '', body: '' });
      await load();
    });

  if (!IS_SAAS_PLATFORM) return null;
  return (
    <div className="space-y-6">
      <CRMPageHeader title="Email" subtitle="Connect Gmail or Outlook, send from Grow with open and click tracking, and keep reusable templates." breadcrumb={BREADCRUMB} />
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
            <h2 className="text-base font-semibold text-gray-900">Your mailbox</h2>
            <p className="text-sm text-gray-600">
              Only emails to or from a lead or contact in Grow are saved. Everything else in your mailbox is ignored. Each person connects their own mailbox.
            </p>
            {status.accounts.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 px-4 py-3 text-sm">
                <div>
                  <p className="font-medium text-gray-900">{PROVIDER_LABEL[a.provider]} · {a.email}</p>
                  <p className="text-xs text-gray-500">
                    {a.status === 'reconnect' ? 'Needs reconnecting' : a.lastSyncAt ? `Last synced ${new Date(a.lastSyncAt).toLocaleString('en-IN')}` : 'Not synced yet'} · {a.messagesSynced} saved
                  </p>
                  {a.lastError ? <p className="text-xs text-red-600">{a.lastError}</p> : null}
                </div>
                <div className="flex gap-2">
                  {a.status === 'reconnect' ? <Button onClick={() => connect(a.provider)} disabled={busy}><Link2 className="mr-1 h-4 w-4" aria-hidden />Reconnect</Button> : (
                    <Button variant="outline" disabled={busy} onClick={() => run(async () => { const r = await emailService.syncNow(); setMessage({ tone: 'ok', text: `Synced: ${r?.stored ?? 0} new email(s) saved.` }); await load(); })}>
                      <RefreshCw className="mr-1 h-4 w-4" aria-hidden />Sync now
                    </Button>
                  )}
                  <Button variant="outline" disabled={busy} onClick={() => run(async () => { await emailService.disconnect(a.id); await load(); })}>
                    <Unplug className="mr-1 h-4 w-4" aria-hidden />Disconnect
                  </Button>
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {status.providers.map((p) => (
                <Button key={p.provider} variant="outline" disabled={busy || !p.configured} onClick={() => connect(p.provider)} title={p.configured ? '' : 'Not set up on this server yet'}>
                  <Link2 className="mr-1 h-4 w-4" aria-hidden />Connect {PROVIDER_LABEL[p.provider]}
                </Button>
              ))}
            </div>
          </Card>

          <Card className="space-y-4 border border-gray-200 p-5">
            <h2 className="text-base font-semibold text-gray-900">Templates</h2>
            <p className="text-sm text-gray-600">Shared with your team. Merge fields: {status.mergeFields.map((f) => `{{${f}}}`).join(' ')}. Add a fallback like {'{{contact.firstName|there}}'}.</p>
            {templates.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-4 py-2.5 text-sm">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setDraft({ id: t.id, name: t.name, subject: t.subject, body: t.body })}>
                  <span className="font-medium text-gray-900">{t.name}</span>
                  <span className="ml-2 text-xs text-gray-500">used {t.uses}×</span>
                </button>
                <Button variant="outline" disabled={busy} aria-label={`Delete ${t.name}`} onClick={() => run(async () => { await emailService.deleteTemplate(t.id); await load(); })}>
                  <Trash2 className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            ))}
            <div className="space-y-3 rounded-lg border border-orange-200 bg-orange-50/40 p-4">
              <input className={inputClass} placeholder="Template name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              <input className={inputClass} placeholder="Subject" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
              <textarea className={inputClass} rows={6} placeholder="Message" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
              <div className="flex justify-end gap-2">
                {draft.id ? <Button variant="outline" onClick={() => setDraft({ id: null, name: '', subject: '', body: '' })}>Cancel edit</Button> : null}
                <Button onClick={saveTemplate} disabled={busy || !draft.name.trim()}>{draft.id ? 'Save template' : 'Add template'}</Button>
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
