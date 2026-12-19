'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, FolderOpen, Settings2, XCircle } from 'lucide-react';
import {
  Avatar,
  Button,
  DashboardKpiRow,
  FilterBar,
  InfoPopover,
  InlineNotice,
  LoadingSpinner,
  Pagination,
  Select,
  Table,
  TableEmptyBelow,
  TableCellTitleSubtitle,
  usePlanFeature,
} from '@webfudge/ui';
import { ratioPercent } from '@webfudge/utils';
import PMPageHeader from '../../components/PMPageHeader';
import PortfolioRiskRadar from '../../components/PortfolioRiskRadar';
import strapiClient from '../../lib/strapiClient';
import { getPmOrgRoleKind } from '../../lib/pmOrgRoles';
import CostRatesModal from '../../components/CostRatesModal';
import { MARGIN_STATUS } from '../../components/ProjectProfitabilityPanel';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const HEALTH = {
  on_track: { label: 'On track', cls: 'bg-sage text-sage-ink', icon: CheckCircle2 },
  at_risk: { label: 'At risk', cls: 'bg-sand-soft text-sand-ink', icon: AlertTriangle },
  off_track: { label: 'Off track', cls: 'bg-rose-soft text-rose-ink', icon: XCircle },
};
const PAGE_SIZE = 10;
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

/** Margin % vs target, revenue minus cost, and a 6-month margin sparkline. */
function MarginCell({ m }) {
  if (!m) return <span className="text-xs text-ink-3">—</span>;
  const S = MARGIN_STATUS[m.status] || MARGIN_STATUS.ok;
  const pts = m.trend.map((t) => t.marginPct);
  const known = pts.filter((v) => v != null);
  const lo = Math.min(0, ...known);
  const hi = Math.max(1, ...known);
  const path = pts
    .map((v, i) => (v == null ? null : `${(i / Math.max(1, pts.length - 1)) * 60},${16 - ((v - lo) / (hi - lo || 1)) * 16}`))
    .filter(Boolean)
    .join(' ');
  return (
    <div title={`Revenue ${inr.format(m.revenue)} · Cost ${inr.format(m.cost)} · Target ${m.targetMarginPct}%`}>
      <div className="flex items-center gap-2">
        <span className={`text-sm font-semibold tabular-nums ${m.status === 'below' ? 'text-rose-ink' : m.status === 'near' ? 'text-sand-ink' : m.status === 'ok' ? 'text-sage-ink' : 'text-ink-3'}`}>
          {m.marginPct == null ? '—' : `${m.marginPct}%`}
        </span>
        {known.length > 1 ? (
          <svg width="60" height="16" className="overflow-visible" aria-hidden>
            <polyline points={path} fill="none" stroke="currentColor" strokeWidth="1.5" className="text-ink-3" />
          </svg>
        ) : null}
      </div>
      <p className="text-xs text-ink-3">{m.status === 'no_revenue' ? S.label : `${inr.format(m.margin)} · target ${m.targetMarginPct}%`}</p>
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
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [clientAccountId, managerId, health, status, sort]);

  // Margin per project (Business plan; admins + managers)
  const profitPlan = usePlanFeature('pm.profitability');
  const [roleKind, setRoleKind] = useState('member');
  useEffect(() => setRoleKind(getPmOrgRoleKind()), []);
  const showMargin = profitPlan.ready && profitPlan.allowed && roleKind !== 'member';
  const [profit, setProfit] = useState(null);
  const [ratesOpen, setRatesOpen] = useState(false);
  const loadProfit = useCallback(async () => {
    if (!showMargin) return setProfit(null);
    try {
      const res = await strapiClient.get('/profitability/summary', { status });
      setProfit(res?.data || null);
    } catch {
      setProfit(null);
    }
  }, [showMargin, status]);
  useEffect(() => {
    loadProfit();
  }, [loadProfit]);
  const marginById = useMemo(() => new Map((profit?.projects || []).map((m) => [m.id, m])), [profit]);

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
        : sort === 'margin'
          ? (marginById.get(a.id)?.marginPct ?? 999) - (marginById.get(b.id)?.marginPct ?? 999)
        : sort === 'burn'
          ? (b.budget?.burn ?? -1) - (a.budget?.burn ?? -1)
          : sort === 'end'
            ? String(a.endDate || '9').localeCompare(String(b.endDate || '9'))
            : a.name.localeCompare(b.name)
    );
  }, [data, health, sort, marginById]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pagedRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const s = data?.summary || {};
  const kpis = [
    { title: 'Projects', value: data ? String(s.total || 0) : '—' },
    { title: 'On track', value: data ? String(s.onTrack || 0) : '—', progress: ratioPercent(s.onTrack, s.total) },
    { title: 'At risk', value: data ? String(s.atRisk || 0) : '—', progress: ratioPercent(s.atRisk, s.total) },
    { title: 'Off track', value: data ? String(s.offTrack || 0) : '—', progress: ratioPercent(s.offTrack, s.total) },
    { title: 'Billable hours', value: data ? `${s.billableHours || 0} h` : '—' },
    ...(showMargin && profit
      ? [
          {
            title: 'Margin',
            value: profit.totals.marginPct == null ? '—' : `${profit.totals.marginPct}%`,
            subtitle: profit.totals.belowTarget ? `${profit.totals.belowTarget} below target` : `Target ${profit.orgTarget}%`,
          },
        ]
      : []),
  ];

  return (
    <div className="p-4 md:p-6 space-y-6">
      <PMPageHeader
        title="Portfolio"
        subtitle={`Every project's health, progress, budget burn${showMargin ? ', margin' : ''} and upcoming milestones on one screen`}
        showBack={false}
        hideBreadcrumb
      />
      <DashboardKpiRow stats={kpis} columns={showMargin && profit ? 'md:grid-cols-3 lg:grid-cols-6' : 'md:grid-cols-2 lg:grid-cols-5'} />
      <PortfolioRiskRadar />

      <FilterBar
        actions={
          <>
            {showMargin && profit?.canManage ? (
              <Button variant="outline" onClick={() => setRatesOpen(true)}>
                <Settings2 className="mr-1.5 h-4 w-4" aria-hidden />
                Cost rates &amp; targets
              </Button>
            ) : null}
          <InfoPopover label="How project health is calculated" align="right">
            <p className="mb-2 font-semibold text-ink">How health is calculated</p>
            <p>
              <span className="font-medium text-rose-ink">Off track</span>: past the end date, 3+ overdue tasks, more than 30% behind the timeline, or over budget.
            </p>
            <p className="mt-1.5">
              <span className="font-medium text-sand-ink">At risk</span>: any overdue task, 15%+ behind, or budget burning faster than time (or 90%+ used).
            </p>
            <p className="mt-1.5 text-ink-3">The dark tick on each bar marks how much of the timeline has elapsed.</p>
            {showMargin ? <p className="mt-1.5 text-ink-3">Margin = Grow invoices (before tax) minus approved timesheet hours × each person’s cost rate.</p> : null}
          </InfoPopover>
          </>
        }
      >
        <Select label="Client" containerClassName="w-48" value={clientAccountId} onChange={setClientAccountId} placeholder="All clients" options={options.clients.map((c) => ({ value: String(c.id), label: c.name }))} />
        <Select label="Manager" containerClassName="w-48" value={managerId} onChange={setManagerId} placeholder="All managers" options={options.managers.map((m) => ({ value: String(m.id), label: m.name }))} />
        <Select
          label="Health"
          containerClassName="w-40"
          value={health}
          onChange={setHealth}
          placeholder="All"
          options={[
            { value: 'off_track', label: 'Off track', leading: <span className="h-2 w-2 rounded-full bg-rose-ink" /> },
            { value: 'at_risk', label: 'At risk', leading: <span className="h-2 w-2 rounded-full bg-sand-ink" /> },
            { value: 'on_track', label: 'On track', leading: <span className="h-2 w-2 rounded-full bg-sage-ink" /> },
          ]}
        />
        <Select
          label="Projects"
          containerClassName="w-48"
          value={status}
          allowEmpty={false}
          onChange={setStatus}
          options={[
            { value: 'active', label: 'Active' },
            { value: 'all', label: 'Including completed' },
          ]}
        />
        <Select
          label="Sort"
          containerClassName="w-52"
          value={sort}
          allowEmpty={false}
          onChange={setSort}
          options={[
            { value: 'health', label: 'Needs attention first' },
            { value: 'burn', label: 'Budget burn' },
            ...(showMargin ? [{ value: 'margin', label: 'Lowest margin' }] : []),
            { value: 'end', label: 'End date' },
            { value: 'name', label: 'Name' },
          ]}
        />
      </FilterBar>

      {ratesOpen ? <CostRatesModal isOpen={ratesOpen} onClose={() => setRatesOpen(false)} onChanged={loadProfit} /> : null}

      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}

      {!data ? (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      ) : (
        <div className="overflow-hidden rounded-card bg-white shadow-card">
          <Table
            variant="modern"
            keyField="id"
            stickyHeader
            maxHeightClass="max-h-[640px]"
            data={pagedRows}
            columns={[
              {
                key: 'name',
                label: 'Project',
                render: (_v, p) => (
                  <Link href={`/projects/${p.slug || p.documentId || p.id}`} className="flex min-w-[14rem] items-center gap-3">
                    <Avatar fallback={(p.name || 'P').charAt(0).toUpperCase()} alt={p.name} size="sm" className="shrink-0 bg-canvas text-ink-2" />
                    <TableCellTitleSubtitle title={p.name} subtitle={[p.client?.name, p.manager?.name].filter(Boolean).join(' · ') || 'No client'} />
                  </Link>
                ),
              },
              {
                key: 'health',
                className: 'whitespace-nowrap',
                label: 'Health',
                render: (_v, p) => {
                  const H = HEALTH[p.health];
                  const Icon = H.icon;
                  return (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 text-xs font-medium ${H.cls}`}
                      title={p.healthReasons.join(' · ')}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden />
                      {H.label}
                    </span>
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
                className: 'whitespace-nowrap',
                label: 'Overdue',
                render: (_v, p) => <span className={`tabular-nums ${p.tasks.overdue ? 'font-semibold text-rose-ink' : 'text-ink-3'}`}>{p.tasks.overdue}</span>,
              },
              {
                key: 'budget',
                className: 'whitespace-nowrap',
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
                    <span className="text-ink-3">No budget</span>
                  ),
              },
              {
                key: 'hoursLogged',
                className: 'whitespace-nowrap',
                label: 'Hours (billable)',
                render: (_v, p) => (
                  <span className="tabular-nums text-ink">
                    {p.hoursLogged} <span className="text-ink-3">({p.billableHours})</span>
                    {p.approvedHours ? <span className="block text-xs text-ink-3">{p.approvedHours} h approved</span> : null}
                  </span>
                ),
              },
              ...(showMargin
                ? [{ key: 'margin', label: 'Margin', render: (_v, p) => <MarginCell m={marginById.get(p.id)} /> }]
                : []),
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
                    <span className="text-ink-3">—</span>
                  ),
              },
              { key: 'endDate', label: 'Ends', className: 'whitespace-nowrap', render: (_v, p) => <span className="whitespace-nowrap text-ink-2">{fmtDate(p.endDate)}</span> },
            ]}
          />
          {rows.length === 0 ? <TableEmptyBelow icon={FolderOpen} title="No projects match" description="Try another filter." /> : null}
          {pageCount > 1 ? (
            <Pagination
              currentPage={page}
              totalPages={pageCount}
              totalItems={rows.length}
              itemsPerPage={PAGE_SIZE}
              onPageChange={setPage}
              className="border-t border-line bg-canvas"
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
