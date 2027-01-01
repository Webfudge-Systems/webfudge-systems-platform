import { axisMoney, changeOf, plural, reportMoney, stepOf, sumDays, trendPoints } from '@webfudge/ui';

const STAGES = { discovery: 'Discovery', prospect: 'Prospect', proposal: 'Proposal', negotiation: 'Negotiation' };
const share = (part, whole) => (whole ? (part / whole) * 100 : null);
const count = (v) => new Intl.NumberFormat('en-IN').format(Math.round(v));
const monthName = (key) => {
  if (key === 'overdue') return 'Close date has passed';
  if (key === 'no-date') return 'No close date';
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};
const waitText = (min) => (min == null ? '–' : min < 120 ? `${min} min` : min < 2880 ? `${Math.round(min / 60)} hours` : `${Math.round(min / 1440)} days`);

/** Everything the Analytics page shows and exports, from the API report and the chosen period. */
export function buildSalesReport(data, range, sourceLabel, who) {
  const { daily, summary, forecast, sla } = data;
  const total = (key) => sumDays(daily[key], range);
  const before = (key) => (range.before ? sumDays(daily[key], range.before) : null);
  const measure = (value, label, format, axisFormat = format) => ({ value, label, total: total(value), before: before(value), points: trendPoints(daily[value], range), format, axisFormat });
  const revenue = measure('revenue', 'Revenue', reportMoney, axisMoney);
  const leads = measure('leads', 'New leads', count);
  const won = measure('won', 'Deals won', count);
  const winRate = share(total('won'), total('won') + total('lost'));
  const winRateBefore = range.before ? share(before('won'), before('won') + before('lost')) : null;
  const openDeals = data.openByStage.reduce((n, r) => n + r.count, 0);

  const kpis = [
    { title: 'Revenue won', value: reportMoney(revenue.total), ...changeOf(revenue.total, revenue.before), subtitle: plural(won.total, 'deal'), trend: revenue.points.map((p) => p.value) },
    { title: 'New leads', value: count(leads.total), ...changeOf(leads.total, leads.before), trend: leads.points.map((p) => p.value) },
    { title: 'Win rate', value: winRate == null ? '–' : `${Math.round(winRate)}%`, ...changeOf(winRate, winRateBefore, { points: true }), subtitle: winRate == null ? 'No deals closed yet' : `${count(won.total)} won, ${count(total('lost'))} lost`, progress: winRate || 0 },
    {
      title: 'Open pipeline today', value: reportMoney(summary.pipelineValue), href: '/sales/deals',
      subtitle: summary.weightedValue == null ? plural(openDeals, 'open deal') : `${axisMoney(summary.weightedValue)} likely to close`,
      progress: summary.weightedValue == null ? undefined : share(summary.weightedValue, summary.pipelineValue) || 0,
    },
  ];

  const cash = (key, label, extra) => ({ key, label, type: 'money', ...extra });
  const number = (key, label, extra) => ({ key, label, type: 'number', ...extra });
  const withId = (rows, key) => rows.map((r) => ({ id: String(r[key] ?? 'none'), ...r }));
  const sources = withId(data.sources, 'source').map((r) => ({ ...r, label: sourceLabel(r.source) }));
  const sections = {
    people: {
      title: 'Salespeople', hint: 'Leads, deals and revenue in this period. Open pipeline is as of today.', rows: withId(data.leaderboard, 'userId'),
      columns: [{ key: 'name', label: 'Name' }, number('leads', 'Leads'), number('contacted', 'Contacted', { pdf: false, page: false }), number('deals', 'New deals', { pdf: false }), number('won', 'Won'), number('lost', 'Lost', { page: false }), { key: 'winRate', label: 'Win rate', type: 'percent' }, cash('revenue', 'Revenue', { strong: true }), cash('openPipeline', 'Open pipeline'), number('slaBreaches', 'Late replies')],
    },
    sources: {
      title: 'Lead sources', hint: 'A won deal counts for the source its lead came from.', rows: sources,
      columns: [{ key: 'label', label: 'Source' }, number('leads', 'Leads'), number('deals', 'New deals'), number('won', 'Won'), { key: 'leadToWonRate', label: 'Won per lead', type: 'percent' }, cash('revenue', 'Revenue', { strong: true }), cash('pipeline', 'Open pipeline')],
    },
    stages: { title: 'Open deals by stage', rows: withId(data.openByStage, 'stage').map((r) => ({ ...r, label: STAGES[r.stage] || r.stage })), columns: [{ key: 'label', label: 'Stage' }, number('count', 'Deals'), cash('value', 'Value')] },
    forecast: forecast && {
      title: 'Forecast by month', hint: 'Open deals by expected close month. "Likely" is the value times the chance of winning.', rows: withId(forecast.byMonth, 'month').map((r) => ({ ...r, label: monthName(r.month) })),
      columns: [{ key: 'label', label: 'Expected close', sortValue: (r) => r.id }, number('count', 'Deals'), cash('value', 'Full value'), cash('weighted', 'Likely', { strong: true })],
    },
    lost: { title: 'Why deals were lost', rows: withId(data.lostReasons, 'reason'), columns: [{ key: 'reason', label: 'Reason' }, number('count', 'Deals'), cash('value', 'Value')] },
  };
  const reply = sla.tracked ? [
    { label: 'Answered in time', value: sla.onTimeRate == null ? '–' : `${Math.round(sla.onTimeRate)}%`, hint: `${count(sla.onTime)} of ${plural(sla.onTime + sla.late + sla.openBreached, 'lead')}` },
    { label: 'Usual first reply', value: waitText(sla.avgFirstContactMinutes) },
    { label: 'Answered late', value: count(sla.late) },
    { label: 'Late and still waiting', value: count(sla.openBreached), tone: sla.openBreached ? 'text-rose-ink' : '' },
  ] : [];

  return {
    kpis, sections, sources, reply, daily,
    measures: [revenue, leads, won],
    flow: data.funnel.map((f) => ({ label: f.label === 'Leads created' ? 'Leads' : f.label === 'Deals created' ? 'New deals' : f.label, value: f.count, text: count(f.count) })),
    file: {
      title: 'Sales report',
      period: [range.text, who].filter(Boolean).join(', '),
      figures: [...kpis.map((k) => ({ label: k.title, value: k.value })), { label: 'Deals won', value: count(won.total) }, ...(summary.weightedValue == null ? [] : [{ label: 'Likely to close', value: reportMoney(summary.weightedValue) }]), ...reply.slice(0, 2).map(({ label, value }) => ({ label, value }))],
      chart: { title: `Revenue by ${stepOf(range.from, range.to)}`, points: revenue.points.map((p) => ({ label: p.label, value: p.value, text: axisMoney(p.value) })) },
      sections: [sections.people, sections.sources, sections.stages, sections.forecast, sections.lost].filter(Boolean),
    },
  };
}

// A campaign with leads but no spend on record has no known cost, not a cost of zero.
const perCost = (key) => (r) => (r.spend ? r[key] : null);
const ADS = [
  { key: 'spend', label: 'Spend', type: 'money' }, { key: 'leads', label: 'Leads', type: 'number' }, { key: 'costPerLead', label: 'Cost per lead', type: 'money', value: perCost('costPerLead') },
  { key: 'qualifiedLeads', label: 'Qualified', type: 'number', pdf: false }, { key: 'costPerQualifiedLead', label: 'Cost per qualified', type: 'money', pdf: false, page: false, value: perCost('costPerQualifiedLead') },
  { key: 'sales', label: 'Sales', type: 'number' }, { key: 'costPerSale', label: 'Cost per sale', type: 'money', value: perCost('costPerSale') }, { key: 'revenue', label: 'Revenue', type: 'money', strong: true },
  { key: 'roas', label: 'Back per ₹1', type: 'money' },
];

/** The Ad attribution page and its files. `old` is the same report for the period before, when there is one. */
export function buildAdReport(data, old, range, platformName) {
  const { totals: t } = data;
  const was = old?.totals;
  const daily = { ...(old?.spendDaily || {}), ...data.spendDaily };
  const spend = { value: 'spend', label: 'Spend', neutral: true, total: t.spend, before: was ? was.spend : null, points: trendPoints(daily, range), format: reportMoney, axisFormat: axisMoney };
  const cost = (v) => (v == null ? '–' : reportMoney(v));
  const kpis = [
    { title: 'Spent on ads', value: reportMoney(t.spend), subtitle: plural(data.campaigns.length, 'campaign'), trend: spend.points.map((p) => p.value) },
    { title: 'Leads from ads', value: count(t.leads), ...changeOf(t.leads, was?.leads), subtitle: `${count(t.qualifiedLeads)} qualified`, progress: share(t.qualifiedLeads, t.leads) || 0 },
    { title: 'Cost per lead', value: cost(t.costPerLead), ...changeOf(t.costPerLead, was?.costPerLead, { lowIsGood: true }), subtitle: t.costPerQualifiedLead == null ? 'No qualified leads yet' : `${cost(t.costPerQualifiedLead)} per qualified lead` },
    { title: 'Cost per sale', value: cost(t.costPerSale), ...changeOf(t.costPerSale, was?.costPerSale, { lowIsGood: true }), subtitle: t.sales ? plural(t.sales, 'sale') : 'No sales yet' },
  ];
  const campaigns = {
    title: 'Campaigns', hint: 'Leads that came in during this period, followed to their sales.',
    rows: data.campaigns.map((c) => ({ id: `${c.platform}:${c.campaignId || c.campaignName}`, name: c.campaignName, ...c })),
    columns: [{ key: 'name', label: 'Campaign' }, ...ADS],
  };
  const ads = {
    title: 'Ads', hint: campaigns.hint,
    rows: data.campaigns.flatMap((c) => c.creatives.map((a, i) => ({ id: `${c.platform}:${c.campaignId || c.campaignName}:${i}`, name: a.adName || 'No ad name', campaign: c.campaignName, ...a }))),
    columns: [{ key: 'name', label: 'Ad' }, { key: 'campaign', label: 'Campaign' }, ...ADS],
  };
  const facts = [
    { label: 'Revenue from ads', value: reportMoney(t.revenue) },
    { label: 'Earned for every ₹1 spent', value: cost(t.roas) },
  ];
  return {
    kpis, facts, campaigns, ads, spend, organic: data.unattributed,
    best: campaigns.rows.filter((c) => c.revenue > 0).sort((a, b) => b.revenue - a.revenue),
    flow: [['Leads', t.leads], ['Qualified', t.qualifiedLeads], ['Sales', t.sales]].map(([label, value]) => ({ label, value, text: count(value) })),
    file: {
      title: 'Ad report',
      period: [range.text, platformName].filter(Boolean).join(', '),
      figures: [...kpis.map((k) => ({ label: k.title, value: k.value })), { label: 'Sales', value: count(t.sales) }, ...facts],
      chart: { title: `Spend by ${stepOf(range.from, range.to)}`, points: spend.points.map((p) => ({ label: p.label, value: p.value, text: axisMoney(p.value) })) },
      sections: [campaigns, ads],
    },
  };
}
