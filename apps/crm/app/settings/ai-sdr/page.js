'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Card, IS_SAAS_PLATFORM, PlanGate, planErrorDetails, SelectField, FormSkeleton } from '@webfudge/ui';
import CRMPageHeader from '../../../components/CRMPageHeader';
import sdrService, { STATUS_LABELS, REASON_LABELS } from '../../../lib/api/sdrService';
import { canManageCRM } from '../../../lib/rbac';

const BREADCRUMB = [
  { label: 'Settings', href: '/settings' },
  { label: 'AI SDR on WhatsApp', href: '/settings/ai-sdr' },
];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const input = 'w-full rounded-lg border border-line px-3 py-2 text-sm focus:border-accent-soft focus:outline-none disabled:bg-canvas';
const label = 'block text-xs font-medium text-ink-2 mb-1';

function Field({ title, help, children }) {
  return (
    <label className="block">
      <span className={label}>{title}</span>
      {children}
      {help && <span className="mt-1 block text-xs text-ink-3">{help}</span>}
    </label>
  );
}

/** G12: per-org settings for the AI SDR (enable, mode, opener, questions, hours, handoff rules, booking) plus what it did lately. SaaS only. */
function SdrSettings() {
  const [s, setS] = useState(null);
  const [meta, setMeta] = useState({ templates: [], bookers: [], fields: [] });
  const [ov, setOv] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const canManage = canManageCRM('settings');

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([sdrService.getSettings(), sdrService.overview().catch(() => null)]);
    setS(a?.data || null);
    setMeta(a?.meta || { templates: [], bookers: [], fields: [] });
    setOv(b?.data || null);
  }, []);
  useEffect(() => {
    load().catch((e) => setMsg(e.message));
  }, [load]);

  if (!s) return msg ? <p className="text-sm text-ink-2">{msg}</p> : <FormSkeleton card label="Loading AI SDR" />;
  const set = (patch) => setS((cur) => ({ ...cur, ...patch }));
  const setIn = (key, patch) => setS((cur) => ({ ...cur, [key]: { ...cur[key], ...patch } }));
  const setQ = (i, patch) => setS((cur) => ({ ...cur, questions: cur.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) }));

  async function save() {
    setBusy(true);
    setMsg('');
    try {
      const res = await sdrService.saveSettings(s);
      setS(res?.data || s);
      setMsg('Saved.');
    } catch (e) {
      setMsg(planErrorDetails(e)?.message || e.message);
    } finally {
      setBusy(false);
    }
  }
  const dis = !canManage || busy;

  return (
    <div className="space-y-6">
      {!meta.aiEnabled && <p className="rounded-card bg-sand-soft p-3 text-sm text-amber-900">Fudge Nexa is not switched on for this workspace, so the AI SDR cannot run yet.</p>}

      {ov && (
        <Card variant="elevated" className="rounded-card p-4">
          <h2 className="text-sm font-semibold text-ink">Last 200 leads</h2>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
            {[
              ['Working now', ov.totals.active],
              ['Meetings booked', ov.totals.booked],
              ['Handed to a person', ov.totals.handedOff],
              ['Waiting for approval', ov.totals.waitingApproval],
              ['Median first reply', ov.medianFirstReplySeconds == null ? 'n/a' : `${ov.medianFirstReplySeconds}s`],
            ].map(([k, v]) => (
              <div key={k}><dt className="text-xs text-ink-2">{k}</dt><dd className="text-lg font-semibold text-ink">{v}</dd></div>
            ))}
          </dl>
          {ov.within60s != null && <p className="mt-2 text-xs text-ink-2">{ov.within60s}% of first messages went out within 60 seconds.</p>}
          {ov.recent.length > 0 && (
            <ul className="mt-3 divide-y divide-line text-xs">
              {ov.recent.slice(0, 8).map((r) => (
                <li key={r.id} className="flex items-center justify-between py-1.5">
                  <Link href={`/sales/lead-companies/${r.leadCompanyId}`} className="text-accent hover:underline">{r.leadName || `Lead ${r.leadCompanyId}`}</Link>
                  <span className="text-ink-2">{STATUS_LABELS[r.status] || r.status}{r.reason && ['handed_off', 'stopped', 'skipped'].includes(r.status) ? ` · ${REASON_LABELS[r.reason] || r.reason}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card variant="elevated" className="rounded-card p-4 space-y-4">
        <label className="flex items-start justify-between gap-4">
          <span>
            <span className="block text-sm font-semibold text-ink">Turn on the AI SDR</span>
            <span className="block text-xs text-ink-2">When a new lead arrives (Meta Lead Ads, website form, imports through lead capture) it messages them on WhatsApp, asks your questions and offers meeting times. Uses AI credits.</span>
          </span>
          <input type="checkbox" className="mt-1 h-4 w-4 accent-orange-500" checked={s.enabled} disabled={dis} onChange={(e) => set({ enabled: e.target.checked })} />
        </label>
        <div className="grid gap-4 md:grid-cols-2">
          <Field title="Business name" help="Used in the greeting.">
            <input className={input} value={s.businessName} disabled={dis} onChange={(e) => set({ businessName: e.target.value })} />
          </Field>
          <Field title="Before anything is sent" help="Approval mode holds every message until someone approves it on the lead.">
            <SelectField className={input} value={s.mode} disabled={dis} onChange={(e) => set({ mode: e.target.value })}>
              <option value="auto">Send automatically</option>
              <option value="approval">Ask a person to approve each message</option>
            </SelectField>
          </Field>
        </div>
        <Field title="Opening message" help="Used when the lead has already messaged you in the last 24 hours. {{name}} and {{business}} are filled in.">
          <textarea className={input} rows={3} value={s.openerText} disabled={dis} onChange={(e) => set({ openerText: e.target.value })} />
        </Field>
        <Field title="Opening template" help="WhatsApp only lets you start a chat with an approved template. Pick one (Connect → Templates). Without it, a new lead who has not messaged you is handed to a person.">
          <SelectField className={input} value={s.openerTemplateId || ''} disabled={dis} onChange={(e) => set({ openerTemplateId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">No template</option>
            {meta.templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.language}, {t.category})</option>)}
          </SelectField>
        </Field>
      </Card>

      <Card variant="elevated" className="rounded-card p-4 space-y-3">
        <h2 className="text-sm font-semibold text-ink">Qualifying questions</h2>
        <p className="text-xs text-ink-2">Asked one at a time, in this order. Each answer is saved to the lead field you pick, then the lead is scored.</p>
        {s.questions.map((q, i) => (
          <div key={i} className="grid gap-2 md:grid-cols-[1fr_220px_auto_auto] md:items-center">
            <input className={input} value={q.text} disabled={dis} placeholder="Question to ask" onChange={(e) => setQ(i, { text: e.target.value })} />
            <SelectField className={input} value={q.field} disabled={dis} onChange={(e) => setQ(i, { field: e.target.value })}>
              <option value="">Do not save to a field</option>
              {meta.fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              {q.field?.startsWith('custom:') && <option value={q.field}>Custom field {q.field.slice(7)}</option>}
            </SelectField>
            <label className="flex items-center gap-1 text-xs text-ink-2"><input type="checkbox" checked={q.required} disabled={dis} onChange={(e) => setQ(i, { required: e.target.checked })} className="accent-orange-500" /> Required</label>
            <Button size="sm" variant="outline" disabled={dis} onClick={() => set({ questions: s.questions.filter((_, j) => j !== i) })}>Remove</Button>
          </div>
        ))}
        {s.questions.length < 8 && (
          <Button size="sm" variant="outline" disabled={dis} onClick={() => set({ questions: [...s.questions, { key: `q${s.questions.length + 1}`, text: '', field: '', required: true }] })}>Add a question</Button>
        )}
      </Card>

      <Card variant="elevated" className="rounded-card p-4 space-y-4">
        <h2 className="text-sm font-semibold text-ink">Working hours</h2>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" className="accent-orange-500" checked={s.hours.enabled} disabled={dis} onChange={(e) => setIn('hours', { enabled: e.target.checked })} />
          Only send the first message during these hours (leads that arrive later are messaged when the hours open)
        </label>
        {s.hours.enabled && (
          <div className="grid gap-3 md:grid-cols-4">
            <Field title="Start"><input type="time" className={input} value={s.hours.start} disabled={dis} onChange={(e) => setIn('hours', { start: e.target.value })} /></Field>
            <Field title="End"><input type="time" className={input} value={s.hours.end} disabled={dis} onChange={(e) => setIn('hours', { end: e.target.value })} /></Field>
            <Field title="Time zone"><input className={input} value={s.hours.timezone} disabled={dis} onChange={(e) => setIn('hours', { timezone: e.target.value })} /></Field>
            <div>
              <span className={label}>Days</span>
              <div className="flex flex-wrap gap-2 text-xs">
                {DAYS.map((d, n) => (
                  <label key={d} className="flex items-center gap-1"><input type="checkbox" className="accent-orange-500" checked={s.hours.days.includes(n)} disabled={dis} onChange={(e) => setIn('hours', { days: e.target.checked ? [...s.hours.days, n] : s.hours.days.filter((x) => x !== n) })} />{d}</label>
                ))}
              </div>
            </div>
          </div>
        )}
        <label className="flex items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" className="accent-orange-500" checked={s.repliesOutsideHours} disabled={dis} onChange={(e) => set({ repliesOutsideHours: e.target.checked })} />
          Keep answering a lead who is already chatting after hours
        </label>
      </Card>

      <Card variant="elevated" className="rounded-card p-4 space-y-4">
        <h2 className="text-sm font-semibold text-ink">Booking and handoff</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="flex items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" className="accent-orange-500" checked={s.booking.enabled} disabled={dis} onChange={(e) => setIn('booking', { enabled: e.target.checked })} />
            Offer meeting times
          </label>
          <Field title="Book when the score is at least"><input type="number" min={0} max={100} className={input} value={s.booking.minScore} disabled={dis} onChange={(e) => setIn('booking', { minScore: Number(e.target.value) })} /></Field>
          <Field title="Whose calendar" help="Needs an enabled booking page (Settings → Cadences & booking page).">
            <SelectField className={input} value={s.booking.pageUserId || ''} disabled={dis} onChange={(e) => setIn('booking', { pageUserId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">The lead owner, else the first booking page</option>
              {meta.bookers.map((b) => <option key={b.userId} value={b.userId}>{b.name}</option>)}
            </SelectField>
          </Field>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="flex items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" className="accent-orange-500" checked={s.handoff.onRequest} disabled={dis} onChange={(e) => setIn('handoff', { onRequest: e.target.checked })} />
            Hand off when the lead asks for a person
          </label>
          <Field title="Hand off after this many lead messages"><input type="number" min={2} max={50} className={input} value={s.handoff.maxTurns} disabled={dis} onChange={(e) => setIn('handoff', { maxTurns: Number(e.target.value) })} /></Field>
          <Field title="Also hand off on these words" help="Comma separated, e.g. refund, complaint, lawyer.">
            <input className={input} value={(s.handoff.keywords || []).join(', ')} disabled={dis} onChange={(e) => setIn('handoff', { keywords: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} />
          </Field>
        </div>
        <Field title="Message to the lead when handing off" help="Leave empty for the default. Not sent in approval mode.">
          <input className={input} value={s.handoff.message} disabled={dis} onChange={(e) => setIn('handoff', { message: e.target.value })} />
        </Field>
        <p className="text-xs text-ink-2">When a person replies in the chat, or hands the chat to the AI themselves, the AI SDR stops. Anyone who writes STOP is never messaged again.</p>
      </Card>

      <div className="flex items-center gap-3">
        <Button loading={Boolean(busy)} disabled={dis} onClick={save}>{busy ? 'Saving…' : 'Save settings'}</Button>
        {!canManage && <span className="text-xs text-ink-3">Only people who manage CRM settings can change this.</span>}
        {msg && <span className="text-xs text-ink-2">{msg}</span>}
      </div>
    </div>
  );
}

export default function AiSdrSettingsPage() {
  return (
    <div className="p-4 md:p-6 space-y-6">
      <CRMPageHeader title="AI SDR on WhatsApp" subtitle="Reply to new leads within a minute, qualify them and book a meeting, then hand off to your team." breadcrumb={BREADCRUMB} />
      {IS_SAAS_PLATFORM ? (
        <PlanGate feature="crm.ai_sdr">
          <SdrSettings />
        </PlanGate>
      ) : (
        <p className="rounded-card border border-line bg-white p-6 text-sm text-ink-2">The AI SDR is available on Webfudge SaaS.</p>
      )}
    </div>
  );
}
