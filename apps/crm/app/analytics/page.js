'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, DashboardProgressRow, FlowFunnel, HatchedBarChart, HeatGrid, InlineNotice, PlanGate, ReportKpis, ReportLine, ReportLines, ReportSkeleton, ReportTable, ReportToolbar, Select, TrendCard, axisMoney, plural, reportMoney, useReportRange } from '@webfudge/ui';
import CRMPageHeader from '../../components/CRMPageHeader';
import strapiClient from '../../lib/strapiClient';
import analyticsService from '../../lib/api/analyticsService';
import { buildSalesReport } from '../../lib/analyticsReport';
import { useLeadSourceLabel } from '../../lib/leadSources';
import { canReadCRM } from '../../lib/rbac';

const personName = (u) => [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || u.email;
const toOptions = (list, nameOf) => list.map((x) => ({ value: String(x.id), label: nameOf(x) }));

/** The forecast by month as bars; the months themselves are in the table below. */
function ForecastCard({ section }) {
  const months = section.rows.filter((r) => /^\d/.test(r.id)).slice(0, 8);
  return (
    <Card title="What could close next" subtitle="Open deals by expected month, times the chance of winning">
      {months.length ? (
        <HatchedBarChart data={months.map((r) => ({ name: r.label.slice(0, 3), value: r.weighted, tip: reportMoney(r.weighted) }))} formatValue={axisMoney} height={220} />
      ) : <p className="text-sm text-ink-2">Add an expected close date to your open deals to see this.</p>}
    </Card>
  );
}

export default function AnalyticsPage() {
  const router = useRouter();
  const canView = canReadCRM('analytics');
  const sourceLabel = useLeadSourceLabel();
  const [ownerId, setOwnerId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [answer, setAnswer] = useState({ data: null, meta: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const latest = useRef(0);
  const { data, meta } = answer;

  const range = useReportRange({ first: data ? data.firstDay || 'none' : '' });
  const { max } = range;
  const [from, to] = max ? ['', ''] : [range.from, range.to];

  const load = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    setError('');
    try {
      const res = await analyticsService.report({ from, to, max, ownerId, departmentId });
      if (mine === latest.current) setAnswer(res);
    } catch (e) {
      if (mine === latest.current) setError(e?.message || 'Could not load your numbers. Please try again.');
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, [from, to, max, ownerId, departmentId]);

  useEffect(() => {
    if (canView) load();
  }, [canView, load]);

  useEffect(() => {
    if (!meta.teamView) return;
    strapiClient.getOrganizationUsers({ pageSize: 200 }).then((r) => setUsers(Array.isArray(r?.data) ? r.data : [])).catch(() => {});
    strapiClient.get('/departments').then((r) => setDepartments(Array.isArray(r?.data) ? r.data : [])).catch(() => {});
  }, [meta.teamView]);

  const who = ownerId ? users.filter((u) => String(u.id) === ownerId).map(personName)[0] : departments.find((d) => String(d.id) === departmentId)?.name;
  const r = useMemo(() => (data && !loading && range.from ? buildSalesReport(data, range, sourceLabel, who) : null), [data, loading, range, sourceLabel, who]);

  if (!canView) return <div className="p-6"><InlineNotice>You don&apos;t have access to Analytics. Ask an admin to turn it on for you.</InlineNotice></div>;
  const earning = r?.sources.filter((s) => s.revenue > 0) || [];

  return (
    <div className="space-y-6 p-4 md:p-6">
      <CRMPageHeader
        title="Analytics"
        subtitle={meta.scope === 'own' ? 'Your leads, deals and revenue' : 'Where leads come from, what closes and who closes it'}
        breadcrumb={[{ label: 'Analytics', href: '/analytics' }]}
      />
      <ReportToolbar range={range} ready={Boolean(r)} report={() => r.file}>
        {meta.teamView ? (
          <>
            {departments.length ? <Select aria-label="Team" containerClassName="w-40" placeholder="All teams" value={departmentId} options={toOptions(departments, (d) => d.name)} onChange={(v) => { setDepartmentId(v || ''); setOwnerId(''); }} /> : null}
            <Select aria-label="Person" containerClassName="w-44" placeholder="Everyone" value={ownerId} options={toOptions(users, personName)} onChange={(v) => { setOwnerId(v || ''); setDepartmentId(''); }} />
          </>
        ) : null}
      </ReportToolbar>
      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
      {!r ? (error ? null : <ReportSkeleton />) : (
        <>
          <ReportKpis items={r.kpis} onOpen={(href) => router.push(href)} />
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <TrendCard title="Sales over time" measures={r.measures} className="xl:col-span-2" />
            <Card title="From lead to sale" subtitle="How many make it to the next step" className="flex flex-col">
              {r.flow.some((s) => s.value) ? <FlowFunnel stages={r.flow} className="flex-1" /> : <p className="text-sm text-ink-2">No leads or deals in this period.</p>}
            </Card>
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card title="Where revenue comes from" subtitle="Won deals by lead source">
              {earning.length ? (
                <div className="space-y-5">
                  {earning.slice(0, 5).map((s, n) => <DashboardProgressRow key={s.id} label={s.label} meta={plural(s.won, 'deal') + ' won'} pill={reportMoney(s.revenue)} avatarFallback={s.label.charAt(0)} percent={(s.revenue / earning[0].revenue) * 100} highlight={n === 0} />)}
                </div>
              ) : <p className="text-sm text-ink-2">No deals won in this period.</p>}
            </Card>
            <Card title="Why deals were lost" subtitle="Deals marked lost in this period">
              {r.sections.lost.rows.length ? <ReportLines>{r.sections.lost.rows.slice(0, 5).map((l) => <ReportLine key={l.id} label={l.reason} hint={reportMoney(l.value)} value={plural(l.count, 'deal')} />)}</ReportLines> : <p className="text-sm text-ink-2">No deals lost in this period.</p>}
            </Card>
            <Card title="How fast you reply" subtitle="First contact with new leads">
              {r.reply.length ? <ReportLines>{r.reply.map((l) => <ReportLine key={l.label} {...l} />)}</ReportLines> : <p className="text-sm text-ink-2">Set a reply time in Settings, under lead assignment, to track this.</p>}
            </Card>
          </div>
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
            <Card title="When leads come in" subtitle="New leads each day, last five months">
              <HeatGrid daily={r.daily.leads} format={(n) => plural(n, 'lead')} label="New leads each day" />
            </Card>
            {r.sections.forecast ? <ForecastCard section={r.sections.forecast} /> : <PlanGate feature="crm.forecast">{null}</PlanGate>}
          </div>
          {meta.scope === 'own' ? null : <ReportTable section={r.sections.people} report={r.file} />}
          <ReportTable section={r.sections.sources} report={r.file} />
          {r.sections.forecast ? <ReportTable section={r.sections.forecast} report={r.file} empty="No open deals." /> : null}
        </>
      )}
    </div>
  );
}
