'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, Paperclip, Send } from 'lucide-react';
import { Button, Card, IS_SAAS_PLATFORM } from '@webfudge/ui';
import whatsappService, { errorCode, errorMessage } from '../lib/api/whatsappService';

const inputClass =
  'w-full rounded-lg border border-line px-3 py-2 text-sm text-ink focus:border-accent-soft focus:outline-none focus:ring-2 focus:ring-orange-500/20';
const bodyOf = (m) => m.body || (m.type === 'template' ? `Template: ${m.template?.name || m.template?.id || ''}` : m.media ? `[${m.media.kind || m.type}] ${m.media.filename || ''}` : `[${m.type}]`);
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
  const text = bodyOf(m);
  return (
    <li className={`flex ${out ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${out ? 'bg-sand-soft text-ink' : 'bg-canvas text-ink'}`}>
        <p className="whitespace-pre-wrap break-words">{text}</p>
        {m.media?.url && out ? (
          <a href={m.media.url} target="_blank" rel="noreferrer" className="text-xs text-accent underline">Open attachment</a>
        ) : null}
        <p className="mt-1 text-[11px] text-ink-2">
          {when(m.sentAt || m.createdAt)}
          {out ? ` \u00b7 ${m.sender === 'bot' ? 'Bot' : m.sentBy?.firstName || 'Agent'} \u00b7 ` : ''}
          {out ? <span className={m.status === 'failed' ? 'text-rose-ink' : ''}>{STATUS[m.status] || m.status}</span> : null}
        </p>
        {m.status === 'failed' && m.errorMessage ? <p className="text-[11px] text-rose-ink">{m.errorMessage}</p> : null}
      </div>
    </li>
  );
}

/**
 * G8: the WhatsApp chat of a lead, contact or deal, with reply, template (outside the 24h window) and attachment link.
 * SaaS only. Pass the record it sits on. Replies go through Fudge Connect, so consent and the 24h window are enforced there.
 * With `onOpen` it is the small card on the overview (last message and a button to the WhatsApp tab);
 * without it, the full-height chat shown in that tab.
 */
export default function WhatsAppPanel({ leadId, contactId, dealId, canEdit, label = 'this record', onOpen }) {
  const full = !onOpen;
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
  const cardRef = useRef(null);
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

  // Opened from the card far down the overview: bring the chat into view.
  useEffect(() => {
    if (full) cardRef.current?.scrollIntoView({ block: 'nearest' });
  }, [full]);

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

  const last = data?.messages?.[data.messages.length - 1];

  return (
    <div ref={cardRef} className={full ? '' : 'mb-6'}>
    <Card variant="elevated" className={full ? 'flex h-[calc(100vh-13rem)] min-h-[520px] flex-col rounded-card' : 'rounded-card'}>
      <div className={`flex items-start justify-between gap-3 ${full ? 'mb-4 border-b border-line pb-4' : 'mb-4'}`}>
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold text-ink">
            <MessageCircle className="h-5 w-5 text-sage-ink" aria-hidden /> WhatsApp
          </h2>
          <p className="mt-1.5 text-base text-ink-2">
            {ready && data.record?.phone ? `Chat with ${label} on ${data.record.phone}.` : `Chat with ${label} without leaving Grow.`}
          </p>
        </div>
        {ready ? (
          <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${windowOpen ? 'bg-sage text-sage-ink' : 'bg-sand-soft text-sand-ink'}`}>
            {windowOpen ? '24h window open' : 'Template only'}
          </span>
        ) : null}
      </div>
      {loadError ? <p className="mb-3 text-sm text-rose-ink" role="alert">{loadError}</p> : null}
      {data && !ready ? <p className="text-sm text-ink-2">{EMPTY_STATE[data.state] || 'WhatsApp is not available for this record.'}</p> : null}
      {!full ? (
        <>
          {ready ? (
            <p className="truncate text-sm text-ink-2">
              {last ? `${last.direction === 'outbound' ? 'You' : 'Them'}: ${bodyOf(last)} \u00b7 ${when(last.sentAt || last.createdAt)}` : 'No messages yet.'}
            </p>
          ) : null}
          <Button type="button" className="mt-3" onClick={onOpen}>
            <MessageCircle className="mr-1 h-4 w-4" aria-hidden /> Open chat
          </Button>
        </>
      ) : ready ? (
        <>
          {data.messages.length ? (
            <ul ref={listRef} className="mb-4 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1" aria-label="WhatsApp messages">
              {data.messages.map((m) => <Bubble key={m.id} m={m} />)}
            </ul>
          ) : (
            <p className="mb-4 flex flex-1 items-center justify-center text-center text-sm text-ink-2">No messages yet. The first message to a customer must be an approved template.</p>
          )}
          {consent && !consent.canFreeForm ? <p className="mb-3 rounded-lg bg-rose-soft px-3 py-2 text-sm text-rose-ink">{CONSENT_TEXT[consent.reason] || CONSENT_TEXT.opted_out}</p> : null}
          {consent && consent.canFreeForm && !consent.canTemplate ? <p className="mb-3 rounded-lg bg-sand-soft px-3 py-2 text-sm text-sand-ink">{CONSENT_TEXT.no_opt_in}</p> : null}
          {message ? <p className={`mb-3 text-sm ${message.tone === 'ok' ? 'text-sage-ink' : 'text-rose-ink'}`} role="status">{message.text}</p> : null}
          {!canEdit || !data.canSend ? (
            <p className="text-sm text-ink-2">You can read this chat but not reply from here.</p>
          ) : blockedAll ? null : useTemplate ? (
            <form onSubmit={sendTemplate} className="space-y-2">
              <p className="text-sm text-ink-2">The customer has not written in the last 24 hours, so only an approved template can be sent.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-xs font-medium text-ink-2">
                  Template ID
                  <input className={`${inputClass} mt-1`} value={tpl.id} onChange={(e) => setTpl({ ...tpl, id: e.target.value })} placeholder="Approved template id" required />
                </label>
                <label className="block text-xs font-medium text-ink-2">
                  Name (optional)
                  <input className={`${inputClass} mt-1`} value={tpl.name} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} placeholder="welcome_offer" />
                </label>
              </div>
              <label className="block text-xs font-medium text-ink-2">
                Variables (comma separated)
                <input className={`${inputClass} mt-1`} value={tpl.params} onChange={(e) => setTpl({ ...tpl, params: e.target.value })} placeholder="Asha, Pro plan" />
              </label>
              <Button loading={Boolean(busy)} type="submit" disabled={busy || !tpl.id.trim() || (consent && !consent.canTemplate)}>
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
                <Button loading={Boolean(busy)} type="submit" disabled={busy || (!text.trim() && !attach.trim())}>
                  <Send className="mr-1 h-4 w-4" aria-hidden /> {busy ? 'Sending\u2026' : 'Send'}
                </Button>
              </div>
            </form>
          ) : null}
        </>
      ) : null}
    </Card>
    </div>
  );
}
