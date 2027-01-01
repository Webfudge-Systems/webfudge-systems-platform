'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Megaphone } from 'lucide-react';
import { Button, Card, DashboardProgressRow, EmptyState, FlowFunnel, IS_SAAS_PLATFORM, InlineNotice, ReportKpis, ReportLine, ReportLines, ReportSkeleton, ReportTable, ReportToolbar, SegmentedControl, Select, TrendCard, plural, reportMoney, useReportRange } from '@webfudge/ui';
import AdSpendModal, { PLATFORMS } from '../../../components/AdSpendModal';
import CRMPageHeader from '../../../components/CRMPageHeader';
import adAttributionService from '../../../lib/api/adAttributionService';
import { buildAdReport } from '../../../lib/analyticsReport';
import { canWriteCRM } from '../../../lib/rbac';

const VIEWS = [{ value: 'campaigns', label: 'Campaigns' }, { value: 'ads', label: 'Ads' }];

export default function AdAttributionPage() {
  const [platform, setPlatform] = useState('');
  const [answer, setAnswer] = useState(null); // { now, before }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState('campaigns');
  const [adding, setAdding] = useState(false);
  const [said, setSaid] = useState('');
  const latest = useRef(0);

  const range = useReportRange({ first: answer?.now.from || '' });
  const { max } = range;
  const [from, to] = max ? ['', ''] : [range.from, range.to];
  const [oldFrom, oldTo] = range.before ? [range.before.from, range.before.to] : ['', ''];

  const load = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    setError('');
    const ask = (period) => adAttributionService.report({ ...period, ...(platform ? { platform } : {}) }).then((r) => r?.data || null);
    try {
      const [now, before] = await Promise.all([ask(max ? { range: 'max' } : { from, to }), oldFrom ? ask({ from: oldFrom, to: oldTo }) : null]);
      if (mine === latest.current) setAnswer({ now, before });
    } catch (e) {
      if (mine === latest.current) setError(e?.message || 'Could not load your ad results. Please try again.');
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, [from, to, max, oldFrom, oldTo, platform]);

  useEffect(() => { if (IS_SAAS_PLATFORM) load(); }, [load]);
  useEffect(() => {
    if (!said) return undefined;
    const timer = setTimeout(() => setSaid(''), 4000);
    return () => clearTimeout(timer);
  }, [said]);

  const platformName = PLATFORMS.find((p) => p.value === platform)?.label;
  const r = useMemo(() => (answer?.now && !loading && range.from ? buildAdReport(answer.now, answer.before, range, platformName) : null), [answer, loading, range, platformName]);

  if (!IS_SAAS_PLATFORM) return <div className="p-6"><InlineNotice>Ad attribution is part of Fudge Grow.</InlineNotice></div>;
  const canAdd = canWriteCRM('analytics');
  const addButton = canAdd ? <Button rounded="pill" onClick={() => setAdding(true)}>Add spend</Button> : null;
  const empty = r && !r.campaigns.rows.length;

  return (
    <div className="space-y-6 p-4 md:p-6">
      <CRMPageHeader
        title="Ad attribution"
        subtitle="What your ads cost and the sales they brought in"
        breadcrumb={[{ label: 'Analytics', href: '/analytics' }, { label: 'Ad attribution', href: '/analytics/ad-attribution' }]}
      />
      <ReportToolbar range={range} ready={Boolean(r)} report={() => r.file}>
        <Select aria-label="Where the ads ran" containerClassName="w-40" placeholder="All platforms" value={platform} options={PLATFORMS} onChange={(v) => setPlatform(v || '')} />
        {empty ? null : addButton}
      </ReportToolbar>
      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
      {!r ? (error ? null : <ReportSkeleton />) : empty ? (
        <Card><EmptyState icon={Megaphone} title="No ad results in this period" description="Add what you spent and your leads and sales line up next to it." action={addButton} /></Card>
      ) : (
        <>
          <ReportKpis items={r.kpis} />
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <TrendCard title="Spend over time" measures={[r.spend]} className="xl:col-span-2" />
            <Card title="From ad to sale" subtitle="Leads from ads in this period" className="flex flex-col">
              {r.flow[0].value ? <FlowFunnel stages={r.flow} className="flex-1" /> : <p className="flex-1 text-sm text-ink-2">No leads from ads in this period.</p>}
              <div className="mt-5 border-t border-line pt-4"><ReportLines>{r.facts.map((f) => <ReportLine key={f.label} {...f} />)}</ReportLines></div>
            </Card>
          </div>
          {r.best.length ? (
            <Card title="Best campaigns" subtitle="By revenue">
              <div className="grid grid-cols-1 gap-x-10 gap-y-5 lg:grid-cols-2">
                {r.best.slice(0, 4).map((c, n) => <DashboardProgressRow key={c.id} label={c.name} meta={`${reportMoney(c.spend)} spent, ${plural(c.sales, 'sale')}`} pill={reportMoney(c.revenue)} avatarFallback={c.name.charAt(0).toUpperCase()} percent={(c.revenue / r.best[0].revenue) * 100} highlight={n === 0} />)}
              </div>
            </Card>
          ) : null}
          <ReportTable key={view} section={r[view]} report={r.file} empty="No ad names were recorded in this period." actions={<SegmentedControl aria-label="Show" options={VIEWS} value={view} onChange={setView} />} />
          {r.organic?.leads > 0 ? <InlineNotice>{`${plural(r.organic.leads, 'lead')} in this period did not come from a known campaign. They brought ${plural(r.organic.sales, 'sale')} worth ${reportMoney(r.organic.revenue)}.`}</InlineNotice> : null}
        </>
      )}
      <AdSpendModal isOpen={adding} onClose={() => setAdding(false)} platform={platform} from={from || answer?.now.from} to={to || answer?.now.to} onSaved={(message) => { setAdding(false); setSaid(message); load(); }} />
      {said ? <InlineNotice floating tone="success">{said}</InlineNotice> : null}
    </div>
  );
}
