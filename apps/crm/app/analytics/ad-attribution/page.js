'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { Button, Card, IS_SAAS_PLATFORM, LoadingSpinner } from '@webfudge/ui';
import CRMPageHeader from '../../../components/CRMPageHeader';
import adAttributionService from '../../../lib/api/adAttributionService';
import { canWriteCRM } from '../../../lib/rbac';

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const money = (v) => (v == null ? '—' : inr.format(Number(v) || 0));
const roas = (v) => (v == null ? '—' : `${v}x`);
const inputCls = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-orange-500 focus:outline-none';

const COLS = [
  ['spend', 'Spend', money], ['leads', 'Leads', (v) => v], ['costPerLead', 'Cost / lead', money],
  ['qualifiedLeads', 'Qualified', (v) => v], ['costPerQualifiedLead', 'Cost / qualified', money],
  ['sales', 'Sales', (v) => v], ['costPerSale', 'Cost / sale', money], ['revenue', 'Revenue', money], ['roas', 'ROAS', roas],
];

const SAMPLE = 'date,campaign_name,ad_name,spend\n2026-12-01,Spring Offer,Video A,1200\n2026-12-01,Spring Offer,Carousel B,800';

export default function AdAttributionPage() {
  const now = new Date();
  const [from, setFrom] = useState(ymd(new Date(now.getTime() - 29 * 86400000)));
  const [to, setTo] = useState(ymd(now));
  const [platform, setPlatform] = useState('meta');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState({});
  const [csv, setCsv] = useState('');
  const [manual, setManual] = useState({ date: ymd(now), campaignName: '', adName: '', spend: '' });
  const [notice, setNotice] = useState('');
  const [adapters, setAdapters] = useState([]);
  const canWrite = canWriteCRM('analytics');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adAttributionService.report({ from, to, ...(platform ? { platform } : {}) });
      setData(res?.data || null);
    } catch (e) {
      setError(e?.message || 'Could not load the report.');
    } finally {
      setLoading(false);
    }
  }, [from, to, platform]);

  useEffect(() => { if (IS_SAAS_PLATFORM) load(); }, [load]);
  useEffect(() => { if (IS_SAAS_PLATFORM) adAttributionService.adapters().then((r) => setAdapters(r?.data || [])).catch(() => {}); }, []);

  const run = async (fn, okMsg) => {
    setNotice('');
    try {
      const r = await fn();
      const d = r?.data || {};
      setNotice(okMsg(d));
      await load();
    } catch (e) {
      setNotice(e?.message || 'That did not work.');
    }
  };

  if (!IS_SAAS_PLATFORM) return <div className="p-6 text-sm text-gray-500">Ad attribution is available in Fudge Grow.</div>;
  const t = data?.totals;

  return (
    <div className="space-y-4 p-4">
      <CRMPageHeader
        title="Ad attribution"
        subtitle="Ad spend per campaign and ad, against leads, qualified leads, sales and invoiced revenue"
        breadcrumb={[{ label: 'Analytics', href: '/analytics' }, { label: 'Ad attribution', href: '/analytics/ad-attribution' }]}
      />

      <Card className="flex flex-wrap items-end gap-3 border border-gray-200 p-4">
        <label className="text-xs text-gray-500">From<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} mt-1 block`} /></label>
        <label className="text-xs text-gray-500">To<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={`${inputCls} mt-1 block`} /></label>
        <label className="text-xs text-gray-500">Platform
          <select value={platform} onChange={(e) => setPlatform(e.target.value)} className={`${inputCls} mt-1 block`}>
            <option value="meta">Meta</option><option value="google">Google</option><option value="other">Other</option><option value="">All</option>
          </select>
        </label>
        <p className="ml-auto max-w-sm text-xs text-gray-500">Leads created in this range, followed to their won deals and invoiced revenue. Deals with no invoice count at deal value.</p>
      </Card>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {loading && !data ? <LoadingSpinner /> : null}

      {t && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-5">
          {[['Spend', money(t.spend)], ['Leads', t.leads], ['Cost / lead', money(t.costPerLead)], ['Sales', t.sales], ['Cost / sale', money(t.costPerSale)]].map(([k, v]) => (
            <Card key={k} className="border border-gray-200 p-3"><p className="text-xs text-gray-500">{k}</p><p className="text-xl font-semibold text-gray-900">{v}</p></Card>
          ))}
        </div>
      )}

      {data && (
        <Card className="overflow-x-auto border border-gray-200">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs text-gray-500">
              <tr><th className="px-3 py-2">Campaign</th>{COLS.map(([k, label]) => <th key={k} className="px-3 py-2 text-right">{label}</th>)}</tr>
            </thead>
            <tbody>
              {data.campaigns.length === 0 && (
                <tr><td colSpan={COLS.length + 1} className="px-3 py-8 text-center text-gray-500">No spend or attributed leads in this range. Add spend below.</td></tr>
              )}
              {data.campaigns.map((c) => {
                const k = `${c.platform}:${c.campaignId || c.campaignName}`;
                return (
                  <Fragment key={k}>
                    <tr className="border-t border-gray-100 hover:bg-gray-50">
                      <td className="px-3 py-2 font-medium text-gray-900">
                        {c.creatives.length > 0 ? (
                          <button type="button" onClick={() => setOpen((o) => ({ ...o, [k]: !o[k] }))} className="text-left" aria-expanded={!!open[k]}>
                            <span className="mr-1 text-gray-400">{open[k] ? '▾' : '▸'}</span>{c.campaignName}
                          </button>
                        ) : c.campaignName}
                      </td>
                      {COLS.map(([key, , f]) => <td key={key} className="px-3 py-2 text-right tabular-nums">{f(c[key])}</td>)}
                    </tr>
                    {open[k] && c.creatives.map((a) => (
                      <tr key={`${k}/${a.adId || a.adName}`} className="bg-gray-50/60 text-gray-600">
                        <td className="py-1.5 pl-8 pr-3">{a.adName}</td>
                        {COLS.map(([key, , f]) => <td key={key} className="px-3 py-1.5 text-right tabular-nums">{f(a[key])}</td>)}
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {data.unattributed?.leads > 0 && (
            <p className="border-t border-gray-100 px-3 py-2 text-xs text-gray-500">
              {data.unattributed.leads} lead(s) in this range have no campaign (organic, or captured without UTM tags): {data.unattributed.sales} sale(s), {money(data.unattributed.revenue)}.
            </p>
          )}
        </Card>
      )}

      {canWrite && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="space-y-3 border border-gray-200 p-4">
            <h2 className="text-sm font-semibold text-gray-900">Add spend for a day</h2>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={manual.date} onChange={(e) => setManual({ ...manual, date: e.target.value })} className={inputCls} aria-label="Date" />
              <input type="number" min="0" placeholder="Spend (INR)" value={manual.spend} onChange={(e) => setManual({ ...manual, spend: e.target.value })} className={inputCls} aria-label="Spend" />
              <input placeholder="Campaign name" value={manual.campaignName} onChange={(e) => setManual({ ...manual, campaignName: e.target.value })} className={inputCls} aria-label="Campaign name" />
              <input placeholder="Ad name (optional)" value={manual.adName} onChange={(e) => setManual({ ...manual, adName: e.target.value })} className={inputCls} aria-label="Ad name" />
            </div>
            <Button onClick={() => run(() => adAttributionService.addSpend({ ...manual, platform: platform || 'meta' }), () => 'Spend saved.')}>Save spend</Button>
          </Card>

          <Card className="space-y-3 border border-gray-200 p-4">
            <h2 className="text-sm font-semibold text-gray-900">Import a CSV</h2>
            <p className="text-xs text-gray-500">Columns: date, campaign_name (or campaign_id), ad_name, spend. Meta Ads Manager exports work as they are. Re-importing a day updates it.</p>
            <textarea value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={SAMPLE} rows={4} className={`${inputCls} w-full font-mono text-xs`} aria-label="CSV text" />
            <div className="flex flex-wrap items-center gap-2">
              <input type="file" accept=".csv,text/csv" aria-label="CSV file" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} className="text-xs" />
              <Button onClick={() => run(() => adAttributionService.importCsv(csv, platform || 'meta'), (d) => `Imported ${d.created} new, ${d.updated} updated${d.skipped ? `, ${d.skipped} skipped` : ''}.`)}>Import</Button>
            </div>
            {adapters.some((a) => a.key === 'mock') && (
              <Button variant="outline" onClick={() => run(() => adAttributionService.sync('mock', from, to), (d) => `Sample data loaded (${d.created} new).`)}>Load sample data</Button>
            )}
          </Card>
        </div>
      )}
      {notice && <p className="text-sm text-gray-700" role="status">{notice}</p>}
    </div>
  );
}
