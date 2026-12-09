'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, Paperclip, Send } from 'lucide-react';
import { Button, Card, IS_SAAS_PLATFORM } from '@webfudge/ui';
import whatsappService, { errorCode, errorMessage } from '../lib/api/whatsappService';

const inputClass =
  'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20';
const when = (v) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const STATUS = { queued: 'Sending', sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Failed' };
const CONSENT_TEXT = {
  opted_out: 'This contact opted out of WhatsApp. Nothing can be sent until they opt back in (they can reply START).',
  no_opt_in: 'Template messages need the contact\u2019s recorded opt-in. Record it in Fudge Connect first.',
};
const EMPTY_STATE = {
  no_connect: 'Your organization has not added Fudge Connect yet. Add it from the app switcher to chat on WhatsApp from here.',
  connect_locked: 'Fudge Connect is locked until you choose a plan.',
  no_channel: 'No WhatsApp number is connected. Ask an admin to connect one in Fudge Connect.',
  no_phone: 'Add a phone number to this record to message it on WhatsApp.',
};

function Bubble({ m }) {
  const out = m.direction === 'outbound';
  const text = m.body || (m.type === 'template' ? `Template: ${m.template?.name || m.template?.id || ''}` : m.media ? `[${m.media.kind || m.type}] ${m.media.filename || ''}` : `[${m.type}]`);
  return (
    <li className={`flex ${out ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${out ? 'bg-orange-50 text-gray-900' : 'bg-gray-100 text-gray-900'}`}>
        <p className="whitespace-pre-wrap break-words">{text}</p>
        {m.media?.url && out ? (
          <a href={m.media.url} target="_blank" rel="noreferrer" className="text-xs text-orange-700 underline">Open attachment</a>
        ) : null}
        <p className="mt-1 text-[11px] text-gray-500">
          {when(m.sentAt || m.createdAt)}
          {out ? ` \u00b7 ${m.sender === 'bot' ? 'Bot' : m.sentBy?.firstName || 'Agent'} \u00b7 ` : ''}
          {out ? <span className={m.status === 'failed' ? 'text-red-600' : ''}>{STATUS[m.status] || m.status}</span> : null}
        </p>
        {m.status === 'failed' && m.errorMessage ? <p className="text-[11px] text-red-600">{m.errorMessage}</p> : null}
      </div>
    </li>
  );
}

/**
 * G8: the WhatsApp chat of a lead, contact or deal, with reply, template (outside the 24h window) and attachment link.
 * SaaS only. Pass the record it sits on. Replies go through Fudge Connect, so consent and the 24h window are enforced there.
 */
export default function WhatsAppPanel({ leadId, contactId, dealId, canEdit, label = 'this record' }) {
  const target = dealId ? { dealId } : contactId ? { contactId } : { leadCompanyId: leadId };
  const recordKey = dealId ? `d${dealId}` : contactId ? `c${contactId}` : `l${leadId}`;
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [text, setText] = useState('');
  const [attach, setAttach] = useState('');
  const [showAttach, setShowAttach] = useState(false);
  const [tpl, setTpl] = useState({ id: '', name: '', params: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const listRef = useRef(null);
  const enabled = IS_SAAS_PLATFORM && Boolean(leadId || contactId || dealId);

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      setData(await whatsappService.thread(target));
      setLoadError('');
    } catch (e) {
      setLoadError(e?.response?.status === 403 ? '' : errorMessage(e, 'Could not load WhatsApp'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, recordKey]);

  useEffect(() => {
    load();
    if (!enabled) return undefined;
    const t = setInterval(() => { if (!document.hidden) load(); }, 15000); // Grow has no realtime stream: refresh while the tab is open
    return () => clearInterval(t);
  }, [load, enabled]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [data?.messages?.length]);

  if (!enabled) return null;

  const ready = data?.state === 'ready';
  const windowOpen = Boolean(data?.serviceWindow?.open);
  const consent = data?.consent;
  const blockedAll = consent && !consent.canFreeForm && !consent.canTemplate;
  const useTemplate = ready && !windowOpen;
  const canTypeFree = ready && windowOpen && (!consent || consent.canFreeForm);

  const submit = async (payload) => {
    setBusy(true);
    setMessage(null);
    try {
      await whatsappService.send(target, payload);
      setText('');
      setAttach('');
      setShowAttach(false);
      await load();
    } catch (e) {
      const code = errorCode(e);
      setMessage({ tone: 'error', text: code === 'CONSENT_BLOCKED' ? CONSENT_TEXT[consent?.reason] || errorMessage(e) : errorMessage(e, 'Could not send') });
      if (e?.response?.status === 422 || e?.response?.status === 403) load();
    } finally {
      setBusy(false);
    }
  };

  const sendFree = (ev) => {
    ev.preventDefault();
    if (!text.trim() && !attach.trim()) return;
    submit({ type: 'text', body: text.trim(), ...(attach.trim() ? { media: { kind: 'document', url: attach.trim(), filename: attach.trim().split('/').pop()?.split('?')[0] || 'file' } } : {}) });
  };
  const sendTemplate = (ev) => {
    ev.preventDefault();
    if (!tpl.id.trim()) return;
    submit({ type: 'template', template: { id: tpl.id.trim(), name: tpl.name.trim() || undefined, params: tpl.params.split(',').map((p) => p.trim()).filter(Boolean) } });
  };

  return (
    <Card variant="elevated" className="mb-6 rounded-xl">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
            <MessageCircle className="h-5 w-5 text-emerald-600" aria-hidden /> WhatsApp
          </h2>
          <p className="mt-1.5 text-base text-gray-500">
            {ready && data.record?.phone ? `Chat with ${label} on ${data.record.phone}.` : `Chat with ${label} without leaving Grow.`}
          </p>
        </div>
        {ready ? (
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${windowOpen ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
            {windowOpen ? '24h window open' : 'Template only'}
          </span>
        ) : null}
      </div>
      {loadError ? <p className="mb-3 text-sm text-red-600" role="alert">{loadError}</p> : null}
      {data && !ready ? <p className="text-sm text-gray-600">{EMPTY_STATE[data.state] || 'WhatsApp is not available for this record.'}</p> : null}
      {ready ? (
        <>
          {data.messages.length ? (
            <ul ref={listRef} className="mb-4 max-h-96 space-y-2 overflow-y-auto pr-1" aria-label="WhatsApp messages">
              {data.messages.map((m) => <Bubble key={m.id} m={m} />)}
            </ul>
          ) : (
            <p className="mb-4 text-sm text-gray-500">No messages yet. The first message to a customer must be an approved template.</p>
          )}
          {consent && !consent.canFreeForm ? <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{CONSENT_TEXT[consent.reason] || CONSENT_TEXT.opted_out}</p> : null}
          {consent && consent.canFreeForm && !consent.canTemplate ? <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{CONSENT_TEXT.no_opt_in}</p> : null}
          {message ? <p className={`mb-3 text-sm ${message.tone === 'ok' ? 'text-emerald-700' : 'text-red-600'}`} role="status">{message.text}</p> : null}
          {!canEdit || !data.canSend ? (
            <p className="text-sm text-gray-500">You can read this chat but not reply from here.</p>
          ) : blockedAll ? null : useTemplate ? (
            <form onSubmit={sendTemplate} className="space-y-2">
              <p className="text-sm text-gray-600">The customer has not written in the last 24 hours, so only an approved template can be sent.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-xs font-medium text-gray-700">
                  Template ID
                  <input className={`${inputClass} mt-1`} value={tpl.id} onChange={(e) => setTpl({ ...tpl, id: e.target.value })} placeholder="Approved template id" required />
                </label>
                <label className="block text-xs font-medium text-gray-700">
                  Name (optional)
                  <input className={`${inputClass} mt-1`} value={tpl.name} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} placeholder="welcome_offer" />
                </label>
              </div>
              <label className="block text-xs font-medium text-gray-700">
                Variables (comma separated)
                <input className={`${inputClass} mt-1`} value={tpl.params} onChange={(e) => setTpl({ ...tpl, params: e.target.value })} placeholder="Asha, Pro plan" />
              </label>
              <Button type="submit" disabled={busy || !tpl.id.trim() || (consent && !consent.canTemplate)}>
                <Send className="mr-1 h-4 w-4" aria-hidden /> {busy ? 'Sending\u2026' : 'Send template'}
              </Button>
            </form>
          ) : canTypeFree ? (
            <form onSubmit={sendFree} className="space-y-2">
              <textarea className={inputClass} rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a reply" aria-label="Reply" />
              {showAttach ? (
                <input className={inputClass} value={attach} onChange={(e) => setAttach(e.target.value)} placeholder="https:// link to a file (PDF, image)" aria-label="Attachment link" />
              ) : null}
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={() => setShowAttach((v) => !v)}>
                  <Paperclip className="mr-1 h-4 w-4" aria-hidden /> Attach
                </Button>
                <Button type="submit" disabled={busy || (!text.trim() && !attach.trim())}>
                  <Send className="mr-1 h-4 w-4" aria-hidden /> {busy ? 'Sending\u2026' : 'Send'}
                </Button>
              </div>
            </form>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
