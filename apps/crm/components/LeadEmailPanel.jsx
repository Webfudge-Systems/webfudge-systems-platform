'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Mail, MousePointerClick, Eye, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { Button, Card, IS_SAAS_PLATFORM } from '@webfudge/ui';
import emailService from '../lib/api/emailService';

const inputClass =
  'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20';
const when = (v) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '');

function ComposeModal({ open, onClose, leadId, contactId, defaultTo, mergeFields, onSent }) {
  const [templates, setTemplates] = useState([]);
  const [to, setTo] = useState(defaultTo || '');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [track, setTrack] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    if (!open) return;
    setTo(defaultTo || '');
    setError('');
    setPreview(null);
    emailService.templates().then(setTemplates).catch(() => setTemplates([]));
  }, [open, defaultTo]);

  if (!open) return null;
  const target = { leadCompanyId: leadId || undefined, contactId: contactId || undefined };
  const apply = (id) => {
    const t = templates.find((x) => String(x.id) === String(id));
    if (t) {
      setSubject(t.subject);
      setBody(t.body);
      setPreview(null);
    }
  };
  const doPreview = async () => {
    setError('');
    try {
      setPreview(await emailService.preview({ ...target, subject, body }));
    } catch (e) {
      setError(e?.response?.data?.error?.message || e?.message || 'Could not preview');
    }
  };
  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await emailService.send({ ...target, to: to.split(/[,;\s]+/).filter(Boolean), subject, body, track });
      onSent?.();
      onClose();
      setSubject('');
      setBody('');
    } catch (e) {
      setError(e?.response?.data?.error?.message || e?.message || 'Could not send');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Send email">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <h2 className="text-lg font-semibold text-gray-900">Send email</h2>
        <div className="mt-4 space-y-3">
          {templates.length ? (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-gray-700">Template</span>
              <select className={inputClass} defaultValue="" onChange={(e) => apply(e.target.value)}>
                <option value="">None</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-gray-700">To</span>
            <input className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@company.com" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-gray-700">Subject</span>
            <input className={inputClass} value={subject} onChange={(e) => setSubject(e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-gray-700">Message</span>
            <textarea className={inputClass} rows={9} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          <p className="text-xs text-gray-500">
            Merge fields: {(mergeFields || []).slice(0, 6).map((f) => `{{${f}}}`).join(', ')}… Add a fallback with {'{{contact.firstName|there}}'}.
          </p>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" className="h-4 w-4 rounded border-gray-300 text-orange-600" checked={track} onChange={(e) => setTrack(e.target.checked)} />
            Track opens and link clicks
          </label>
          {preview ? (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
              <p className="font-medium text-gray-900">{preview.subject}</p>
              <p className="mt-1 whitespace-pre-wrap text-gray-700">{preview.body}</p>
              {preview.unresolved?.length ? <p className="mt-2 text-red-600">No value for: {preview.unresolved.join(', ')}</p> : null}
            </div>
          ) : null}
          {error ? (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="outline" onClick={doPreview} disabled={busy}>
            Preview
          </Button>
          <Button onClick={send} disabled={busy || !to.trim() || !subject.trim() || !body.trim()}>
            Send
          </Button>
        </div>
      </div>
    </div>
  );
}

/** G9: emails on a lead (synced + sent from Grow) with open/click counts and a compose button. SaaS only. */
export default function LeadEmailPanel({ leadId, defaultTo, canEdit, onChanged }) {
  const [status, setStatus] = useState(null);
  const [messages, setMessages] = useState([]);
  const [composing, setComposing] = useState(false);

  const load = useCallback(async () => {
    if (!leadId) return;
    try {
      const [s, m] = await Promise.all([emailService.status(), emailService.messages({ leadCompanyId: leadId })]);
      setStatus(s);
      setMessages(m);
    } catch {
      /* no access: panel stays empty */
    }
  }, [leadId]);

  useEffect(() => {
    load();
  }, [load]);

  if (!IS_SAAS_PLATFORM || !leadId) return null;
  const connected = (status?.accounts || []).some((a) => a.status === 'active');

  return (
    <Card variant="elevated" className="rounded-xl">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">Email</h2>
          <p className="mt-1 text-sm text-gray-500">Emails with this lead from your connected Gmail or Outlook.</p>
        </div>
        {canEdit && connected ? (
          <Button onClick={() => setComposing(true)}>
            <Mail className="mr-1 h-4 w-4" aria-hidden />
            Send email
          </Button>
        ) : null}
      </div>
      {status && !connected ? (
        <p className="text-sm text-gray-600">
          Connect your mailbox to send from Grow and see emails here.{' '}
          <Link href="/settings/email" className="font-medium text-orange-600 hover:underline">
            Connect Gmail or Outlook
          </Link>
        </p>
      ) : null}
      {messages.length ? (
        <ul className="divide-y divide-gray-100">
          {messages.map((m) => (
            <li key={m.id} className="flex items-start gap-3 py-3">
              {m.direction === 'inbound' ? (
                <ArrowDownLeft className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-label="Received" />
              ) : (
                <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" aria-label="Sent" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-gray-900">{m.subject || '(no subject)'}</p>
                <p className="truncate text-xs text-gray-500">{m.snippet}</p>
                <p className="mt-1 text-xs text-gray-400">
                  {m.direction === 'inbound' ? `From ${m.fromAddress}` : `To ${(m.toAddresses || []).join(', ')}`} · {when(m.sentAt)}
                </p>
              </div>
              {m.direction === 'outbound' && m.tracked ? (
                <div className="flex shrink-0 gap-3 text-xs text-gray-500">
                  <span className="inline-flex items-center gap-1" title={m.firstOpenedAt ? `First opened ${when(m.firstOpenedAt)}` : 'Not opened yet'}>
                    <Eye className="h-3.5 w-3.5" aria-hidden /> {m.opens}
                  </span>
                  <span className="inline-flex items-center gap-1" title="Link clicks">
                    <MousePointerClick className="h-3.5 w-3.5" aria-hidden /> {m.clicks}
                  </span>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : connected ? (
        <p className="text-sm text-gray-500">No emails with this lead yet.</p>
      ) : null}
      <ComposeModal
        open={composing}
        onClose={() => setComposing(false)}
        leadId={leadId}
        defaultTo={defaultTo}
        mergeFields={status?.mergeFields}
        onSent={() => {
          load();
          onChanged?.();
        }}
      />
    </Card>
  );
}
