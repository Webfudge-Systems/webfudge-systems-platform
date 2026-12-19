'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Clock, Flag, FolderOpen, XCircle } from 'lucide-react';
import { Card, DashboardKpiRow, LoadingSpinner, Select, Table, InlineNotice, EmptyState } from '@webfudge/ui';
import { ratioPercent } from '@webfudge/utils';
import PMPageHeader from '../../components/PMPageHeader';
import strapiClient from '../../lib/strapiClient';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const HEALTH = {
  on_track: { label: 'On track', cls: 'bg-sage text-sage-ink', icon: CheckCircle2 },
  at_risk: { label: 'At risk', cls: 'bg-sand-soft text-sand-ink', icon: AlertTriangle },
  off_track: { label: 'Off track', cls: 'bg-rose-soft text-rose-ink', icon: XCircle },
};
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '—');

function Bar({ value, tone = 'bg-ink-3', marker }) {
  const v = value == null ? 0 : Math.min(100, value);
  return (
    <div className="relative h-1 w-full rounded-pill bg-canvas-2">
      <div className={`h-1 rounded-pill ${tone}`} style={{ width: `${v}%` }} />
      {marker != null ? <div className="absolute -top-1 h-3 w-px bg-ink" style={{ left: `${Math.min(100, marker)}%` }} title={`${marker}% of time elapsed`} /> : null}
    </div>
  );
}

export default function PortfolioPage() {
  const [data, setData] = useState(null);
  const [options, setOptions] = useState({ clients: [], managers: [] });
  const [clientAccountId, setClientAccountId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [health, setHealth] = useState('');
  const [status, setStatus] = useState('active');
  const [sort, setSort] = useState('health');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await strapiClient.get('/portfolio', { status, ...(clientAccountId ? { clientAccountId } : {}), ...(managerId ? { managerId } : {}) });
      const d = res?.data;
      setData(d);
      if (!clientAccountId && !managerId) setOptions({ clients: d?.clients || [], managers: d?.managers || [] });
    } catch (e) {
      setError(e?.message || 'Could not load the portfolio');
      setData({ projects: [], summary: { total: 0 } });
    }
  }, [status, clientAccountId, managerId]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(() => {
    const list = (data?.projects || []).filter((p) => !health || p.health === health);
    const rank = { off_track: 0, at_risk: 1, on_track: 2 };
    return [...list].sort((a, b) =>
      sort === 'health'
        ? rank[a.health] - rank[b.health] || b.tasks.overdue - a.tasks.overdue
        : sort === 'burn'
          ? (b.budget?.burn ?? -1) - (a.budget?.burn ?? -1)
          : sort === 'end'
            ? String(a.endDate || '9').localeCompare(String(b.endDate || '9'))
            : a.name.localeCompare(b.name)
    );
  }, [data, health, sort]);

  const s = data?.summary || {};
  const kpis = [
    { title: 'Projects', value: data ? String(s.total || 0) : '—' },
    { title: 'On track', value: data ? String(s.onTrack || 0) : '—', progress: ratioPercent(s.onTrack, s.total) },
    { title: 'At risk', value: data ? String(s.atRisk || 0) : '—', progress: ratioPercent(s.atRisk, s.total) },
    { title: 'Off track', value: data ? String(s.offTrack || 0) : '—', progress: ratioPercent(s.offTrack, s.total) },
    { title: 'Billable hours', value: data ? `${s.billableHours || 0} h` : '—' },
  ];

  return (
    <div className="p-4 md:p-6 space-y-6">
      <PMPageHeader
        title="Portfolio"
        subtitle="Every project's health, progress, budget burn and upcoming milestones on one screen"
        breadcrumb={[
          { label: 'Dashboard', href: '/' },
          { label: 'Portfolio', href: '/analytics' },
        ]}
      />
      <DashboardKpiRow stats={kpis} columns="md:grid-cols-2 lg:grid-cols-5" />

      <Card className="flex flex-wrap items-end gap-3 p-4">
        <div className="w-48">
          <Select label="Client" value={clientAccountId} onChange={setClientAccountId} placeholder="All clients" options={options.clients.map((c) => ({ value: String(c.id), label: c.name }))} />
        </div>
        <div className="w-48">
          <Select label="Manager" value={managerId} onChange={setManagerId} placeholder="All managers" options={options.managers.map((m) => ({ value: String(m.id), label: m.name }))} />
        </div>
        <div className="w-40">
          <Select
            label="Health"
            value={health}
            onChange={setHealth}
            placeholder="All"
            options={[
              { value: 'off_track', label: 'Off track' },
              { value: 'at_risk', label: 'At risk' },
              { value: 'on_track', label: 'On track' },
            ]}
          />
        </div>
        <div className="w-48">
          <Select
            label="Projects"
            value={status}
            allowEmpty={false}
            onChange={setStatus}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'all', label: 'Including completed' },
            ]}
          />
        </div>
        <div className="w-52">
          <Select
            label="Sort"
            value={sort}
            allowEmpty={false}
            onChange={setSort}
            options={[
              { value: 'health', label: 'Needs attention first' },
              { value: 'burn', label: 'Budget burn' },
              { value: 'end', label: 'End date' },
              { value: 'name', label: 'Name' },
            ]}
          />
        </div>
      </Card>

      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}

      {!data ? (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      ) : (
        <Card className="p-3">
          {!rows.length ? (
            <EmptyState icon={FolderOpen} title="No projects match" description="Try another filter." className="py-8" />
          ) : (
            <Table
              keyField="id"
              columns={[
                {
                  key: 'name',
                  label: 'Project',
                  render: (_v, p) => (
                    <div>
                      <Link href={`/projects/${p.slug || p.documentId || p.id}`} className="font-semibold text-ink hover:text-accent">
                        {p.name}
                      </Link>
                      <p className="text-xs text-ink-3">{[p.client?.name, p.manager?.name].filter(Boolean).join(' · ') || '—'}</p>
                    </div>
                  ),
                },
                {
                  key: 'health',
                  label: 'Health',
                  render: (_v, p) => {
                    const H = HEALTH[p.health];
                    const Icon = H.icon;
                    return (
                      <div>
                        <span className={`inline-flex items-center gap-1 rounded-pill px-2.5 py-1 text-[11px] font-semibold ${H.cls}`} title={p.healthReasons.join(' · ')}>
                          <Icon className="h-3.5 w-3.5" aria-hidden />
                          {H.label}
                        </span>
                        {p.healthReasons.length ? <p className="mt-1 max-w-[12rem] text-xs text-ink-3">{p.healthReasons.join(' · ')}</p> : null}
                      </div>
                    );
                  },
                },
                {
                  key: 'complete',
                  label: 'Progress',
                  render: (_v, p) => (
                    <div className="min-w-[9rem]">
                      <div className="mb-1.5 flex justify-between text-xs text-ink-3">
                        <span>{p.complete == null ? 'No tasks' : `${p.complete}% done`}</span>
                        <span>
                          {p.tasks.done}/{p.tasks.total}
                        </span>
                      </div>
                      <Bar value={p.complete} tone="bg-accent" marker={p.elapsed} />
                    </div>
                  ),
                },
                {
                  key: 'overdue',
                  label: 'Overdue',
                  render: (_v, p) => <span className={`tabular-nums ${p.tasks.overdue ? 'font-semibold text-rose-ink' : 'text-ink-3'}`}>{p.tasks.overdue}</span>,
                },
                {
                  key: 'budget',
                  label: 'Budget burn',
                  render: (_v, p) =>
                    p.budget ? (
                      <div className="min-w-[9rem]">
                        <div className="mb-1.5 flex justify-between gap-2 text-xs text-ink-3">
                          <span>{p.budget.burn == null ? 'Set an hourly rate' : `${p.budget.burn}% used`}</span>
                          <span>{p.budget.type === 'hours' ? `${p.budget.used} / ${p.budget.budget} h` : `${inr.format(p.budget.used)} / ${inr.format(p.budget.budget)}`}</span>
                        </div>
                        <Bar value={p.budget.burn} tone={p.budget.burn > 100 ? 'bg-rose-ink' : p.budget.burn >= 90 ? 'bg-sand-ink' : 'bg-ink-3'} marker={p.elapsed} />
                      </div>
                    ) : (
                      <span className="text-xs text-ink-3">No budget</span>
                    ),
                },
                {
                  key: 'hoursLogged',
                  label: 'Hours (billable)',
                  render: (_v, p) => (
                    <span className="tabular-nums text-ink">
                      {p.hoursLogged} <span className="text-ink-3">({p.billableHours})</span>
                      {p.approvedHours ? <span className="block text-xs text-ink-3">{p.approvedHours} h approved</span> : null}
                    </span>
                  ),
                },
                {
                  key: 'milestones',
                  label: 'Next milestones',
                  render: (_v, p) =>
                    p.milestones.length ? (
                      <ul className="space-y-0.5 text-xs">
                        {p.milestones.map((m) => (
                          <li key={m.id} className={m.overdue ? 'text-rose-ink' : 'text-ink-2'}>
                            {fmtDate(m.due)} · {m.name}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-xs text-ink-3">—</span>
                    ),
                },
                { key: 'endDate', label: 'Ends', render: (_v, p) => <span className="text-ink-2">{fmtDate(p.endDate)}</span> },
              ]}
              data={rows}
            />
          )}
        </Card>
      )}
      <p className="text-xs text-ink-3">
        Health: off track when past the end date, 3+ overdue tasks, more than 30% behind the timeline or over budget; at risk with any overdue task, 15%+ behind or
        budget burning faster than time (or 90%+ used). The dark tick on each bar marks how much of the timeline has elapsed.
      </p>
    </div>
  );
}
