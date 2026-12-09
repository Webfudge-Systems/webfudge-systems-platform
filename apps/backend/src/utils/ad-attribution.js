'use strict';

/**
 * G24 ad-to-revenue attribution. Pure functions (no DB): the controller loads spend rows, leads,
 * deals and invoices for an org and hands them here.
 *
 * Cohort model: leads created in [from, to] are attributed to a campaign / ad (Meta lead-ad
 * attribution, else UTM / click ids on the lead), and followed to their won deals and invoiced
 * revenue whenever that happened. Spend is the spend dated inside [from, to].
 *   CPL = spend / leads, CPQL = spend / qualified leads, cost per sale = spend / won deals,
 *   ROAS = revenue / spend.
 */

const QUALIFIED = new Set(['QUALIFIED', 'CONVERTED', 'CLIENT']);
const BILLED = new Set(['SENT', 'PAID', 'OVERDUE', 'PARTIAL']);
const PLATFORMS = ['meta', 'google', 'other'];

const s = (v, n = 200) => (v == null ? '' : String(v).trim().slice(0, n));
const num = (v) => {
  const n = Number(String(v ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const lc = (v) => s(v).toLowerCase();
const div = (a, b) => (b > 0 ? Math.round((a / b) * 100) / 100 : null);

function normalizePlatform(v) {
  const p = lc(v);
  if (/^(meta|facebook|fb|instagram|ig)/.test(p)) return 'meta';
  if (/^(google|adwords|gads|youtube)/.test(p)) return 'google';
  return PLATFORMS.includes(p) ? p : p ? 'other' : 'meta';
}

// ── CSV ──────────────────────────────────────────────────────────────────────

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cur = '';
  let q = false;
  const src = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (q) {
      if (c === '"' && src[i + 1] === '"') { cur += '"'; i += 1; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cur); cur = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const HEADER_ALIASES = {
  date: ['date', 'day', 'reporting_starts', 'reporting_start'],
  platform: ['platform', 'network', 'channel'],
  campaignId: ['campaign_id', 'campaignid'],
  campaignName: ['campaign_name', 'campaign'],
  adId: ['ad_id', 'adid'],
  adName: ['ad_name', 'ad', 'creative', 'creative_name'],
  spend: ['spend', 'amount_spent', 'cost', 'amount'],
  impressions: ['impressions', 'impr'],
  clicks: ['clicks', 'link_clicks'],
  currency: ['currency'],
};

function headerKey(h) {
  const k = lc(h).replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  for (const [field, names] of Object.entries(HEADER_ALIASES)) if (names.includes(k)) return field;
  return null;
}

/** CSV text → raw row objects keyed by field. */
function csvToRows(text) {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], error: 'The CSV needs a header row and at least one data row.' };
  const keys = table[0].map(headerKey);
  if (!keys.includes('date') || !keys.includes('spend')) return { rows: [], error: 'The CSV needs at least a "date" and a "spend" column.' };
  const rows = table.slice(1).map((r) => {
    const o = {};
    keys.forEach((k, i) => { if (k && r[i] !== undefined) o[k] = r[i]; });
    return o;
  });
  return { rows };
}

// ── Spend rows ───────────────────────────────────────────────────────────────

function validDate(v) {
  const d = s(v, 40);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d) || /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(d);
  if (!m) return null;
  const iso = m[1].length === 4 ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}-${m[2]}-${m[1]}`;
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== iso ? null : iso;
}

/** One spend row → clean row + dedupe key, or { error }. */
function normalizeSpendRow(raw, defaults = {}) {
  const date = validDate(raw.date);
  if (!date) return { error: `Bad date "${s(raw.date, 30)}" (use YYYY-MM-DD).` };
  const spend = num(raw.spend);
  if (!(spend >= 0) || raw.spend === '' || raw.spend == null) return { error: 'Spend must be a number of 0 or more.' };
  const platform = normalizePlatform(raw.platform || defaults.platform);
  const campaignId = s(raw.campaignId, 120);
  const campaignName = s(raw.campaignName, 200);
  if (!campaignId && !campaignName) return { error: 'Give the campaign a name or an id.' };
  const adId = s(raw.adId, 120);
  const adName = s(raw.adName, 200);
  const row = {
    date, platform, campaignId, campaignName, adId, adName,
    spend: Math.round(spend * 100) / 100,
    currency: (s(raw.currency || defaults.currency, 8) || 'INR').toUpperCase(),
    impressions: Math.max(0, Math.round(num(raw.impressions))),
    clicks: Math.max(0, Math.round(num(raw.clicks))),
    source: s(defaults.source, 20) || 'manual',
  };
  row.externalKey = [date, platform, lc(campaignId || campaignName), lc(adId || adName)].join('|').slice(0, 480);
  return { row };
}

// ── Lead → campaign ──────────────────────────────────────────────────────────

/** Where a lead came from: { platform, campaignId, campaignName, adId, adName } or null. */
function attributionOfLead(lead, adIndex) {
  let meta = lead?.metaAttribution;
  if (meta && !meta.campaignId && !meta.campaignName && meta.adId) { // C17: a CTWA ad id alone resolves to its campaign through the spend rows
    const hit = adIndex?.get(`meta:${lc(meta.adId)}`);
    meta = { ...meta, campaignId: hit?.campaignId || '', campaignName: hit?.campaignName || `CTWA ad ${s(meta.adId, 60)}`, adName: meta.adName || hit?.adName || '' };
  }
  if (meta && (meta.campaignId || meta.campaignName)) {
    return {
      platform: 'meta', campaignId: s(meta.campaignId), campaignName: s(meta.campaignName), adId: s(meta.adId), adName: s(meta.adName),
    };
  }
  const sd = lead?.sourceDetails && typeof lead.sourceDetails === 'object' ? lead.sourceDetails : {};
  const utm = { ...sd, ...(sd.utm && typeof sd.utm === 'object' ? sd.utm : {}) };
  const campaign = s(utm.utm_campaign);
  const src = s(utm.utm_source);
  const platform = utm.gclid ? 'google' : utm.fbclid ? 'meta' : src ? normalizePlatform(src) : null;
  if (!campaign || !platform) return null;
  return { platform, campaignId: '', campaignName: campaign, adId: '', adName: s(utm.utm_content) };
}

// ── Report ───────────────────────────────────────────────────────────────────

const blank = () => ({ spend: 0, impressions: 0, clicks: 0, leads: 0, qualifiedLeads: 0, sales: 0, revenue: 0 });
const finish = (b) => ({
  ...b,
  spend: Math.round(b.spend * 100) / 100,
  revenue: Math.round(b.revenue * 100) / 100,
  costPerLead: div(b.spend, b.leads),
  costPerQualifiedLead: div(b.spend, b.qualifiedLeads),
  costPerSale: div(b.spend, b.sales),
  roas: div(b.revenue, b.spend),
});

/**
 * @param {object} p { spendRows, leads, deals, invoices }
 *   leads: { id, status, metaAttribution, sourceDetails }  (already restricted to the cohort)
 *   deals: { id, stage, value, leadId }
 *   invoices: { dealId, status, total }
 */
function buildReport({ spendRows = [], leads = [], deals = [], invoices = [], platform = null }) {
  const campaigns = new Map(); // key -> { ...meta, totals, ads: Map }
  const byId = new Map();
  const byName = new Map();

  const ensure = (plat, id, name) => {
    const found = (id && byId.get(`${plat}:${id}`)) || (name && byName.get(`${plat}:${lc(name)}`));
    let c = found;
    if (!c) {
      c = { key: `${plat}:${id || lc(name)}`, platform: plat, campaignId: id || '', campaignName: name || '', totals: blank(), ads: new Map() };
      campaigns.set(c.key, c);
    }
    if (id) byId.set(`${plat}:${id}`, c);
    if (name) byName.set(`${plat}:${lc(name)}`, c);
    if (!c.campaignName && name) c.campaignName = name;
    if (!c.campaignId && id) c.campaignId = id;
    return c;
  };
  const ensureAd = (c, id, name) => {
    if (!id && !name) return null;
    c.adById = c.adById || new Map();
    c.adByName = c.adByName || new Map();
    let a = (id && c.adById.get(lc(id))) || (name && c.adByName.get(lc(name)));
    if (!a) { a = { adId: id || '', adName: name || '', totals: blank() }; c.ads.set(c.ads.size, a); }
    if (id) c.adById.set(lc(id), a);
    if (name) c.adByName.set(lc(name), a);
    if (!a.adName && name) a.adName = name;
    if (!a.adId && id) a.adId = id;
    return a;
  };

  const currencies = new Set();
  for (const r of spendRows) {
    if (platform && r.platform !== platform) continue;
    currencies.add(r.currency || 'INR');
    const c = ensure(r.platform, r.campaignId, r.campaignName);
    const a = ensureAd(c, r.adId, r.adName);
    for (const t of [c.totals, a?.totals]) {
      if (!t) continue;
      t.spend += num(r.spend); t.impressions += num(r.impressions); t.clicks += num(r.clicks);
    }
  }

  const dealsByLead = new Map();
  for (const d of deals) {
    if (d.leadId == null) continue;
    if (!dealsByLead.has(d.leadId)) dealsByLead.set(d.leadId, []);
    dealsByLead.get(d.leadId).push(d);
  }
  const billed = new Map();
  for (const inv of invoices) {
    if (inv.dealId == null || !BILLED.has(String(inv.status || '').toUpperCase())) continue;
    billed.set(inv.dealId, (billed.get(inv.dealId) || 0) + num(inv.total));
  }

  const adIndex = new Map();
  for (const r of spendRows) if (r.adId && (r.campaignId || r.campaignName)) adIndex.set(`${r.platform}:${lc(r.adId)}`, r);
  const unattributed = blank();
  let invoicedSales = 0;
  let valueFallbackSales = 0;
  for (const lead of leads) {
    const at = attributionOfLead(lead, adIndex);
    if (at && platform && at.platform !== platform) continue;
    const myDeals = dealsByLead.get(lead.id) || [];
    const won = myDeals.filter((d) => lc(d.stage) === 'won');
    const qualified = QUALIFIED.has(String(lead.status || '').toUpperCase()) || myDeals.length > 0;
    let revenue = 0;
    for (const d of won) {
      if (billed.get(d.id) > 0) { revenue += billed.get(d.id); invoicedSales += 1; } else { revenue += num(d.value); valueFallbackSales += 1; }
    }
    const targets = [];
    if (at) {
      const c = ensure(at.platform, at.campaignId, at.campaignName);
      targets.push(c.totals, ensureAd(c, at.adId, at.adName)?.totals);
    } else targets.push(unattributed);
    for (const t of targets) {
      if (!t) continue;
      t.leads += 1; if (qualified) t.qualifiedLeads += 1; t.sales += won.length; t.revenue += revenue;
    }
  }

  const list = [...campaigns.values()]
    .map((c) => ({
      platform: c.platform, campaignId: c.campaignId, campaignName: c.campaignName || c.campaignId,
      ...finish(c.totals),
      creatives: [...c.ads.values()].map((a) => ({ adId: a.adId, adName: a.adName || a.adId, ...finish(a.totals) }))
        .sort((x, y) => y.revenue - x.revenue || y.spend - x.spend),
    }))
    .sort((x, y) => y.spend - x.spend || y.leads - x.leads);

  const total = blank();
  for (const c of list) for (const k of Object.keys(total)) total[k] += c[k];
  return {
    campaigns: list,
    totals: finish(total),
    unattributed: { leads: unattributed.leads, qualifiedLeads: unattributed.qualifiedLeads, sales: unattributed.sales, revenue: Math.round(unattributed.revenue * 100) / 100 },
    currencies: [...currencies],
    revenueBasis: { invoicedSales, dealValueSales: valueFallbackSales },
  };
}

module.exports = { parseCsv, csvToRows, normalizeSpendRow, normalizePlatform, attributionOfLead, buildReport, validDate };
