'use client';

import { useEffect, useRef, useState } from 'react';
import { Sparkles, Mail, Copy, RefreshCw, Check } from 'lucide-react';
import {
  Button,
  Modal,
  Select,
  Textarea,
  Input,
  SegmentedControl,
  UpgradePrompt,
  planErrorDetails,
  IS_SAAS_PLATFORM,
  Skeleton,
} from '@webfudge/ui';
import askGrowService from '../../lib/api/askGrowService';

const CHANNELS = [
  { value: 'email', label: 'Email' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'call', label: 'Call script' },
];

// Purpose maps to the backend draft kind; the extra line tells Nexa what the message is for.
const PURPOSES = [
  { value: 'followup', label: 'Follow-up', kind: 'followup', hint: '' },
  { value: 'intro', label: 'Intro', kind: 'email', hint: 'This is a first introduction.' },
  { value: 'meeting', label: 'Meeting request', kind: 'email', hint: 'Ask for a short meeting and suggest two time slots.' },
  { value: 'nudge', label: 'Proposal nudge', kind: 'proposal_intro', hint: 'Gently nudge them about the proposal we sent.' },
  { value: 'thanks', label: 'Thank you', kind: 'followup', hint: 'Thank them and confirm the next step.' },
];

const TONES = [
  { value: 'brand', label: 'Brand tone' },
  { value: 'Friendly', label: 'Friendly' },
  { value: 'Professional', label: 'Professional' },
  { value: 'Short and direct', label: 'Short and direct' },
];

const LENGTHS = [
  { value: 'Short', label: 'Short' },
  { value: 'Medium', label: 'Medium' },
];

const CHANNEL_HINT = {
  email: '',
  whatsapp: 'Write it as a short WhatsApp message with no subject line.',
  call: 'Write it as a call script with an opening, two questions and a close.',
};

/** Opens the user's email composer with the draft filled in (the CRM's existing composer is mailto). */
export function openInEmailComposer({ to, subject, body }) {
  const q = new URLSearchParams();
  if (subject) q.set('subject', subject);
  if (body) q.set('body', body);
  window.location.href = `mailto:${encodeURIComponent(to || '')}?${q.toString().replace(/\+/g, '%20')}`;
}

/**
 * G20 Draft anything: from a lead / deal / contact, Fudge Nexa drafts an email, WhatsApp message or call
 * script in the org's brand tone. The draft is editable and goes into the email composer; nothing is
 * sent from here. SaaS only; uses AI credits.
 */
export default function DraftWithAiButton({ recordType, recordId, defaultTo = '', recipient = '', className = '' }) {
  const [open, setOpen] = useState(false);
  const [channel, setChannel] = useState('email');
  const [purpose, setPurpose] = useState('followup');
  const [toneChoice, setToneChoice] = useState('brand');
  const [length, setLength] = useState('Short');
  const [instructions, setInstructions] = useState('');
  const [versions, setVersions] = useState([]); // newest last, max 3
  const [current, setCurrent] = useState(0);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState(null);
  const [tone, setTone] = useState(null);
  const [toneMsg, setToneMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const draftRef = useRef(null);

  useEffect(() => {
    if (!open || tone) return;
    askGrowService.getBrandTone().then(setTone).catch(() => setTone({ tone: '', signature: '' }));
  }, [open, tone]);

  if (!IS_SAAS_PLATFORM || !recordId) return null;

  const draft = versions[current] || null;
  const setDraft = (patch) => setVersions((vs) => vs.map((v, i) => (i === current ? { ...v, ...patch } : v)));

  const generate = async (extra = '') => {
    setStatus('loading');
    setError(null);
    const p = PURPOSES.find((x) => x.value === purpose) || PURPOSES[0];
    const parts = [
      CHANNEL_HINT[channel],
      p.hint,
      toneChoice !== 'brand' ? `Tone: ${toneChoice}.` : '',
      `Length: ${length}.`,
      extra,
      instructions.trim(),
    ].filter(Boolean);
    try {
      const d = await askGrowService.draft({ recordType, recordId, kind: p.kind, instructions: parts.join(' ').slice(0, 580) });
      setVersions((vs) => {
        const next = [...vs, { ...d, to: d.to || defaultTo || '' }].slice(-3);
        setCurrent(next.length - 1);
        return next;
      });
      setStatus('done');
    } catch (err) {
      // The real provider message stays in the server log; the user sees what to do next.
      setError({ plan: planErrorDetails(err) });
      setStatus('error');
    }
  };

  const saveTone = async () => {
    try {
      setTone(await askGrowService.setBrandTone(tone));
      setToneMsg('Saved for your organization.');
    } catch (err) {
      setToneMsg(err?.message || 'Only CRM settings managers can change the brand tone.');
    }
  };

  const copy = async () => {
    await navigator.clipboard?.writeText(channel === 'email' ? `${draft.subject}\n\n${draft.body}` : draft.body);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const onKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && status !== 'loading') {
      e.preventDefault();
      generate();
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" className={className} onClick={() => setOpen(true)}>
        <Sparkles className="mr-1.5 h-4 w-4 text-accent" aria-hidden />
        Draft with Nexa
      </Button>
      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Draft with Fudge Nexa"
        description={recipient ? `For ${recipient}` : 'Pick a channel and purpose, then draft.'}
        variant="ai"
        size="lg"
      >
        <div className="space-y-5" onKeyDown={onKeyDown}>
          <SegmentedControl aria-label="Channel" value={channel} onChange={setChannel} options={CHANNELS} />

          <div className="grid gap-3 sm:grid-cols-3">
            <Select label="Purpose" value={purpose} onChange={(e) => setPurpose(e?.target ? e.target.value : e)} options={PURPOSES.map(({ value, label }) => ({ value, label }))} />
            <Select label="Tone" value={toneChoice} onChange={(e) => setToneChoice(e?.target ? e.target.value : e)} options={TONES} />
            <Select label="Length" value={length} onChange={(e) => setLength(e?.target ? e.target.value : e)} options={LENGTHS} />
          </div>

          {toneChoice === 'brand' && !tone?.tone ? (
            <details className="rounded-ctl bg-canvas px-3 py-2 text-sm">
              <summary className="cursor-pointer text-ink-2">Brand tone is not set. Set it for your team</summary>
              <div className="mt-2 space-y-2">
                <Textarea label="How should drafts sound?" rows={2} value={tone?.tone || ''} onChange={(e) => setTone({ ...(tone || {}), tone: e.target.value })} placeholder="Warm, plain English, no jargon. Short sentences." />
                <Input label="Signature" value={tone?.signature || ''} onChange={(e) => setTone({ ...(tone || {}), signature: e.target.value })} placeholder="Team Acme" />
                <div className="flex items-center gap-3">
                  <Button size="sm" variant="outline" onClick={saveTone}>Save brand tone</Button>
                  {toneMsg ? <span className="text-xs text-ink-2">{toneMsg}</span> : null}
                </div>
              </div>
            </details>
          ) : null}

          <Textarea
            label="Anything to mention? (optional)"
            rows={2}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="e.g. the site visit on Monday"
          />

          {status === 'error' ? (
            error?.plan ? (
              <UpgradePrompt {...error.plan} />
            ) : (
              <Modal.Callout tone="danger">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>Nexa couldn&apos;t write this draft. Try again in a moment.</span>
                  <Button size="sm" variant="outline" rounded="pill" onClick={() => generate()}>Try again</Button>
                </div>
              </Modal.Callout>
            )
          ) : null}

          <div ref={draftRef} className="rounded-card bg-canvas p-4">
            {status === 'loading' ? (
              <div className="space-y-2" aria-label="Writing the draft">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-11/12" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            ) : draft ? (
              <div className="space-y-3">
                {channel === 'email' ? (
                  <>
                    <Input label="To" value={draft.to} onChange={(e) => setDraft({ to: e.target.value })} />
                    <Input label="Subject" value={draft.subject} onChange={(e) => setDraft({ subject: e.target.value })} />
                  </>
                ) : null}
                <Textarea label={channel === 'call' ? 'Script' : 'Message'} rows={8} value={draft.body} onChange={(e) => setDraft({ body: e.target.value })} />
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" rounded="pill" onClick={() => generate('Make it shorter.')}>Make shorter</Button>
                  <Button size="sm" variant="outline" rounded="pill" onClick={() => generate('Make it friendlier.')}>Make friendlier</Button>
                  {versions.length > 1 ? (
                    <span className="ml-auto flex items-center gap-1 text-xs text-ink-2">
                      Version
                      {versions.map((_, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setCurrent(i)}
                          className={`h-6 w-6 rounded-full text-xs font-medium ${i === current ? 'bg-accent text-white' : 'bg-white text-ink-2 hover:text-ink'}`}
                          aria-label={`Version ${i + 1}`}
                          aria-current={i === current}
                        >
                          {i + 1}
                        </button>
                      ))}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="text-sm text-ink-2">Pick a channel and purpose, then draft. Nothing is sent from here.</p>
            )}
          </div>

          <Modal.Footer>
            <Button variant="ghost" rounded="pill" className="bg-rose-soft text-rose-ink hover:bg-rose-soft hover:text-rose-ink sm:mr-auto" onClick={() => setOpen(false)}>Cancel</Button>
            {draft ? (
              <>
                <Button variant="outline" rounded="pill" onClick={copy}>
                  {copied ? <Check className="mr-1.5 h-4 w-4" aria-hidden /> : <Copy className="mr-1.5 h-4 w-4" aria-hidden />}
                  {copied ? 'Copied' : 'Copy'}
                </Button>
                {channel === 'email' ? (
                  <Button variant="outline" rounded="pill" onClick={() => openInEmailComposer(draft)}>
                    <Mail className="mr-1.5 h-4 w-4" aria-hidden /> Use in email
                  </Button>
                ) : null}
              </>
            ) : null}
            <Button rounded="pill" loading={status === 'loading'} onClick={() => generate()}>
              {draft ? <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden /> : <Sparkles className="mr-1.5 h-4 w-4" aria-hidden />}
              {draft ? 'Redraft' : 'Draft'}
            </Button>
          </Modal.Footer>
        </div>
      </Modal>
    </>
  );
}
