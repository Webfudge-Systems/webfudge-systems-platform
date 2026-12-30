'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, CalendarDays, Layers, Mail, MessageCircle, Phone, ListChecks, Plus, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FormSectionCard,
  IS_SAAS_PLATFORM,
  Input,
  InlineNotice,
  KPICard,
  Select,
  TableSkeleton,
  Table,
  TabsWithActions,
  Textarea,
} from '@webfudge/ui';
import CRMPageHeader from '../../../components/CRMPageHeader';
import cadenceService, { STEP_TYPE_LABELS, STOP_REASON_LABELS } from '../../../lib/api/cadenceService';
import { canWriteCRM } from '../../../lib/rbac';

const STEP_ICON = { call: Phone, task: ListChecks, email: Mail, whatsapp: MessageCircle };
const PLACEHOLDERS = ['{{firstName}}', '{{lastName}}', '{{company}}', '{{ownerName}}'];

const TEMPLATES = [
  {
    key: 'followup',
    label: 'New lead follow-up (7 days)',
    name: 'New lead follow-up',
    description: 'A call, a message and an email over the first week.',
    steps: [
      { day: 1, type: 'call', title: 'Intro call with {{company}}', subject: '', body: '' },
      { day: 2, type: 'whatsapp', title: '', subject: '', body: 'Hi {{firstName}}, this is {{ownerName}}. Following up on your enquiry.' },
      { day: 4, type: 'email', title: '', subject: 'Quick question, {{firstName}}', body: 'Hi {{firstName}},\n\nI wanted to follow up about {{company}}. Would a short call this week work?\n\n{{ownerName}}' },
    ],
  },
  {
    key: 'quote',
    label: 'Quote follow-up',
    name: 'Quote follow-up',
    description: 'Check in after a quote goes out.',
    steps: [
      { day: 2, type: 'email', title: '', subject: 'Did the quote reach you, {{firstName}}?', body: 'Hi {{firstName}},\n\nJust checking that you received our quote for {{company}} and whether you have any questions.\n\n{{ownerName}}' },
      { day: 5, type: 'call', title: 'Quote follow-up call with {{company}}', subject: '', body: '' },
    ],
  },
];

const fmt = (d) => (d ? new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const fromTemplate = (t) => ({ name: t.name, description: t.description, steps: t.steps.map((s) => ({ ...s })) });

function StepCard({ step, index, count, open, channels, onToggle, onChange, onMove, onRemove, onInsert, canWrite }) {
  const Icon = STEP_ICON[step.type] || ListChecks;
  const unavailable = channels.find((c) => c.key === step.type && c.available === false);
  const preview = step.title || step.subject || step.body || 'No content yet';
  return (
    <div className="rounded-card bg-white ring-1 ring-line">
      <div className="flex items-center gap-3 px-4 py-3">
        <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent">Day {step.day}</span>
        <Icon className="h-4 w-4 shrink-0 text-ink-2" aria-hidden />
        <button type="button" onClick={onToggle} className="min-w-0 flex-1 text-left" aria-expanded={open}>
          <p className="text-sm font-medium text-ink">{STEP_TYPE_LABELS[step.type]}</p>
          <p className="truncate text-xs text-ink-2">{preview}</p>
        </button>
        {canWrite ? (
          <div className="flex shrink-0 gap-1">
            <button type="button" disabled={index === 0} onClick={() => onMove(-1)} className="p-1 text-ink-3 hover:text-ink-2 disabled:opacity-30" aria-label="Move up"><ArrowUp className="h-4 w-4" /></button>
            <button type="button" disabled={index === count - 1} onClick={() => onMove(1)} className="p-1 text-ink-3 hover:text-ink-2 disabled:opacity-30" aria-label="Move down"><ArrowDown className="h-4 w-4" /></button>
            <button type="button" onClick={onRemove} className="p-1 text-ink-3 hover:text-rose-ink" aria-label="Remove step"><Trash2 className="h-4 w-4" /></button>
          </div>
        ) : null}
      </div>
      {open ? (
        <div className="space-y-3 border-t border-line px-4 py-4">
          <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
            <Input label="Day" type="number" min={1} max={90} value={step.day} disabled={!canWrite} onChange={(e) => onChange({ day: Number(e.target.value) })} />
            <Select
              label="Channel"
              value={step.type}
              disabled={!canWrite}
              onChange={(v) => onChange({ type: v?.target ? v.target.value : v })}
              options={Object.entries(STEP_TYPE_LABELS).map(([k, v]) => ({
                value: k,
                label: k === 'whatsapp' ? `${v} · coming with Fudge Connect` : v,
              }))}
            />
          </div>
          {(step.type === 'call' || step.type === 'task') && (
            <Input label="Task title" placeholder="e.g. Intro call with {{company}}" value={step.title} disabled={!canWrite} onChange={(e) => onChange({ title: e.target.value })} />
          )}
          {step.type === 'email' && (
            <Input label="Subject" value={step.subject} disabled={!canWrite} onChange={(e) => onChange({ subject: e.target.value })} />
          )}
          <Textarea
            label={step.type === 'email' || step.type === 'whatsapp' ? 'Message' : 'Notes (optional)'}
            rows={4}
            value={step.body}
            disabled={!canWrite}
            onChange={(e) => onChange({ body: e.target.value })}
          />
          {canWrite ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-ink-2">Insert</span>
              {PLACEHOLDERS.map((p) => (
                <button key={p} type="button" onClick={() => onInsert(p)} className="rounded-full bg-canvas px-2.5 py-1 text-xs font-medium text-ink-2 hover:text-ink">
                  {p}
                </button>
              ))}
            </div>
          ) : null}
          {unavailable ? (
            <InlineNotice tone="info">{unavailable.reason} Until then this step creates a task for the rep with the message to send.</InlineNotice>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default function CadencesPage() {
  const canWrite = canWriteCRM('leads');
  const [cadences, setCadences] = useState([]);
  const [channels, setChannels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null); // { id?, name, description, steps }
  const [openStep, setOpenStep] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [enrollments, setEnrollments] = useState([]);
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await cadenceService.list();
      setCadences(res?.data || []);
      setChannels(res?.meta?.channels || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!form?.id) return setEnrollments([]);
    cadenceService.enrollments({ cadenceId: form.id }).then((r) => setEnrollments(r?.data || [])).catch(() => setEnrollments([]));
  }, [form?.id]);

  const counts = useMemo(
    () => ({
      all: cadences.length,
      active: cadences.filter((c) => c.status === 'active').length,
      paused: cadences.filter((c) => c.status === 'paused').length,
    }),
    [cadences]
  );

  const visible = useMemo(
    () =>
      cadences.filter(
        (c) => (tab === 'all' || c.status === tab) && (!query.trim() || c.name.toLowerCase().includes(query.trim().toLowerCase()))
      ),
    [cadences, tab, query]
  );

  if (!IS_SAAS_PLATFORM) {
    return <div className="p-6 text-sm text-ink-2">Cadences are available in Fudge Grow.</div>;
  }

  const startNew = (tpl = TEMPLATES[0]) => {
    setForm(fromTemplate(tpl));
    setOpenStep(0);
  };
  const setStep = (i, patch) => setForm((f) => ({ ...f, steps: f.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  const moveStep = (i, dir) =>
    setForm((f) => {
      const steps = [...f.steps];
      const [s] = steps.splice(i, 1);
      steps.splice(i + dir, 0, s);
      return { ...f, steps };
    });
  const insertPlaceholder = (i, token) => {
    const s = form.steps[i];
    const field = s.type === 'email' || s.type === 'whatsapp' ? 'body' : s.type === 'task' || s.type === 'call' ? 'title' : 'body';
    setStep(i, { [field]: `${s[field] || ''}${token}` });
  };

  async function save() {
    setSaving(true);
    setError('');
    try {
      const payload = { name: form.name, description: form.description, steps: form.steps };
      const res = form.id ? await cadenceService.update(form.id, payload) : await cadenceService.create(payload);
      setForm({ ...res.data });
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(c) {
    await cadenceService.update(c.id, { status: c.status === 'active' ? 'paused' : 'active' });
    await load();
  }

  async function archive(c) {
    if (!window.confirm(`Archive "${c.name}"? Leads in it stop getting steps.`)) return;
    await cadenceService.archive(c.id);
    if (form?.id === c.id) setForm(null);
    await load();
  }

  async function stop(e) {
    await cadenceService.stopEnrollment(e.id);
    const r = await cadenceService.enrollments({ cadenceId: form.id });
    setEnrollments(r?.data || []);
  }

  const columns = [
    {
      key: 'name',
      label: 'Name',
      render: (_, c) => (
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{c.name}</p>
          {c.description ? <p className="truncate text-xs text-ink-2">{c.description}</p> : null}
        </div>
      ),
    },
    {
      key: 'steps',
      label: 'Steps',
      render: (_, c) => {
        const days = Math.max(0, ...c.steps.map((s) => Number(s.day) || 0));
        return <span className="whitespace-nowrap text-sm">{c.steps.length} steps over {days} days</span>;
      },
    },
    {
      key: 'channels',
      label: 'Channels',
      render: (_, c) => (
        <div className="flex items-center gap-1.5">
          {[...new Set(c.steps.map((s) => s.type))].map((t) => {
            const Icon = STEP_ICON[t] || ListChecks;
            return <Icon key={t} className="h-4 w-4 text-ink-2" aria-label={STEP_TYPE_LABELS[t]} />;
          })}
        </div>
      ),
    },
    { key: 'enrolled', label: 'Enrolled', render: (_, c) => <span className="text-sm tabular-nums">{c.activeCount} running · {c.totalCount} total</span> },
    {
      key: 'status',
      label: 'Status',
      render: (_, c) => <Badge variant={c.status === 'active' ? 'success' : 'default'} size="sm">{c.status === 'active' ? 'Active' : 'Paused'}</Badge>,
    },
    {
      key: 'actions',
      label: '',
      render: (_, c) =>
        canWrite ? (
          <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
            <Button size="sm" variant="ghost" onClick={() => toggleStatus(c)}>{c.status === 'active' ? 'Pause' : 'Resume'}</Button>
            <Button size="sm" variant="ghost" onClick={() => archive(c)}>Archive</Button>
          </div>
        ) : null,
    },
  ];

  const running = cadences.reduce((n, c) => n + (c.activeCount || 0), 0);
  const enrolled = cadences.reduce((n, c) => n + (c.totalCount || 0), 0);

  return (
    <div className="space-y-6 p-4 md:p-6">
      <CRMPageHeader
        title="Cadences"
        subtitle="Follow-up sequences by day. Each lead stops getting steps as soon as they reply."
        breadcrumb={[
          { label: 'Dashboard', href: '/' },
          { label: 'Sales', href: '/sales' },
          { label: 'Cadences', href: '/sales/cadences' },
        ]}
        actions={
          canWrite ? (
            <Button onClick={() => startNew()}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden /> New cadence
            </Button>
          ) : null
        }
      />

      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}

      {form ? (
        <div className="space-y-4">
          <FormSectionCard icon={Layers} title="Details" description="Name the cadence and say what it is for.">
            <div className="grid gap-4 md:grid-cols-2">
              <Input label="Name" value={form.name} disabled={!canWrite} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Textarea label="What is it for? (optional)" rows={2} value={form.description} disabled={!canWrite} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
          </FormSectionCard>

          <FormSectionCard icon={CalendarDays} title="Steps" description="Day 1 runs when the lead is enrolled. Emails go from your workspace mail sender.">
            <div className="space-y-2">
              {form.steps.map((s, i) => (
                <StepCard
                  key={i}
                  step={s}
                  index={i}
                  count={form.steps.length}
                  open={openStep === i}
                  channels={channels}
                  canWrite={canWrite}
                  onToggle={() => setOpenStep(openStep === i ? -1 : i)}
                  onChange={(patch) => setStep(i, patch)}
                  onMove={(dir) => moveStep(i, dir)}
                  onRemove={() => setForm((f) => ({ ...f, steps: f.steps.filter((_, j) => j !== i) }))}
                  onInsert={(token) => insertPlaceholder(i, token)}
                />
              ))}
              {canWrite ? (
                <Button
                  variant="outline"
                  rounded="pill"
                  onClick={() => {
                    setForm((f) => ({ ...f, steps: [...f.steps, { day: (f.steps.at(-1)?.day || 0) + 2, type: 'task', title: '', subject: '', body: '' }] }));
                    setOpenStep(form.steps.length);
                  }}
                >
                  <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add step
                </Button>
              ) : null}
            </div>
          </FormSectionCard>

          {form.id ? (
            <Card className="rounded-card">
              <h3 className="mb-3 text-base font-semibold text-ink">Leads in this cadence</h3>
              {enrollments.length === 0 ? (
                <p className="text-sm text-ink-2">Nobody yet. Open a lead and use Enrol in cadence.</p>
              ) : (
                <Table
                  variant="modernEmbedded"
                  keyField="id"
                  data={enrollments}
                  columns={[
                    { key: 'lead', label: 'Lead', render: (_, e) => (e.leadCompany ? <Link className="text-accent hover:underline" href={`/sales/lead-companies/${e.leadCompany.id}`}>{e.leadCompany.companyName}</Link> : '—') },
                    { key: 'status', label: 'Status', render: (_, e) => (e.status === 'stopped' ? STOP_REASON_LABELS[e.stopReason] || 'Stopped' : e.status === 'active' ? 'Running' : 'Completed') },
                    { key: 'next', label: 'Next step', render: (_, e) => (e.status === 'active' ? fmt(e.nextRunAt) : '—') },
                    { key: 'stop', label: '', render: (_, e) => (canWrite && e.status === 'active' ? <Button size="sm" variant="ghost" onClick={() => stop(e)}>Stop</Button> : null) },
                  ]}
                />
              )}
            </Card>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" rounded="pill" onClick={() => setForm(null)}>Close</Button>
            {canWrite ? (
              <Button rounded="pill" loading={saving} onClick={save}>{form.id ? 'Save cadence' : 'Create cadence'}</Button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            <KPICard title="Active cadences" value={counts.active} compact />
            <KPICard title="Paused" value={counts.paused} compact />
            <KPICard title="Leads running" value={running} compact />
            <KPICard title="Leads enrolled" value={enrolled} compact />
          </div>

          <TabsWithActions
            variant="pill"
            tabs={[
              { key: 'all', label: 'All', badge: String(counts.all) },
              { key: 'active', label: 'Active', badge: String(counts.active) },
              { key: 'paused', label: 'Paused', badge: String(counts.paused) },
            ]}
            activeTab={tab}
            onTabChange={setTab}
            showSearch
            searchQuery={query}
            onSearchChange={setQuery}
            searchPlaceholder="Search cadences"
            afterTabs={
              <Link href="/meetings/booking-page" className="text-sm font-medium text-ink-2 hover:text-ink">
                My booking page
              </Link>
            }
          />

          <div className="overflow-hidden rounded-card bg-white shadow-card">
            {loading ? (
              <TableSkeleton label="Loading cadences" />
            ) : cadences.length === 0 ? (
              <EmptyState
                icon={Layers}
                title="No cadences yet"
                description="A cadence is a set of timed follow-ups. A lead leaves it when they reply."
                action={
                  canWrite ? (
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button onClick={() => startNew()}>Create your first cadence</Button>
                      {TEMPLATES.map((t) => (
                        <Button key={t.key} variant="outline" onClick={() => startNew(t)}>{t.label}</Button>
                      ))}
                    </div>
                  ) : null
                }
              />
            ) : (
              <Table
                columns={columns}
                data={visible}
                keyField="id"
                variant="modern"
                onRowClick={(c) => {
                  setForm({ ...c });
                  setOpenStep(0);
                }}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
