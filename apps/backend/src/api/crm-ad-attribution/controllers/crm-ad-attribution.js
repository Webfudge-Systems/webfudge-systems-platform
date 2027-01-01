'use strict';

/**
 * G24 ad-to-revenue attribution (SaaS only; 404 on Internal). Reads need Analytics read, entering
 * / importing / syncing spend needs Analytics write. All data is scoped to the caller's org.
 */

const { isSaas } = require('../../../utils/platform');
const { requireModuleAccess } = require('../../../utils/rbac');
const A = require('../../../utils/ad-attribution');
const { getAdapter, listAdapters } = require('../../../utils/ad-spend-adapters');

const SPEND_UID = 'api::crm-ad-attribution.crm-ad-spend';
const LEAD_UID = 'api::lead-company.lead-company';
const DEAL_UID = 'api::deal.deal';
const INVOICE_UID = 'api::invoice.invoice';
const MAX_ROWS = 2000;
const MAX_RANGE_DAYS = 3660;

const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};

function guard(ctx, level) {
  if (!isSaas()) { ctx.notFound(); return false; }
  if (!ctx.state.user) { ctx.unauthorized('Missing or invalid credentials'); return false; }
  if (!ctx.state.orgId) { ctx.forbidden('No active organization'); return false; }
  return !requireModuleAccess(ctx, 'crm', 'analytics', level);
}

const todayIso = () => new Date().toISOString().slice(0, 10);
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

function range(ctx, src = ctx.query || {}) {
  const to = A.validDate(src.to) || todayIso();
  const from = A.validDate(src.from) || addDays(to, -29);
  if (from > to) return { error: '"from" must not be after "to".' };
  if (Date.parse(to) - Date.parse(from) > MAX_RANGE_DAYS * 86400000) return { error: 'Pick a range of ten years or less.' };
  return { from, to };
}

const chunks = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };
const serialize = (r) => ({
  id: r.id, date: r.date, platform: r.platform, campaignId: r.campaignId || '', campaignName: r.campaignName || '',
  adId: r.adId || '', adName: r.adName || '', spend: Number(r.spend) || 0, currency: r.currency, impressions: r.impressions || 0,
  clicks: r.clicks || 0, source: r.source,
});

async function spendRows(orgId, from, to) {
  return strapi.entityService.findMany(SPEND_UID, {
    filters: { organization: { id: orgId }, date: { $gte: from, $lte: to } },
    sort: [{ date: 'desc' }],
    limit: 20000,
  });
}

/** The day of the first lead or ad spend, for the "Maximum" period. */
async function firstDay(orgId) {
  const first = (uid, field) => strapi.entityService.findMany(uid, { filters: { organization: { id: orgId } }, fields: [field], sort: [{ [field]: 'asc' }], limit: 1 });
  const [[lead], [spend]] = await Promise.all([first(LEAD_UID, 'createdAt'), first(SPEND_UID, 'date')]);
  return [lead && new Date(lead.createdAt).toISOString(), spend?.date].filter(Boolean).map((v) => String(v).slice(0, 10)).sort()[0] || todayIso();
}

/** Insert or update spend rows (one per day + campaign + ad). Returns counts. */
async function upsertRows(orgId, rows) {
  let created = 0;
  let updated = 0;
  for (const r of rows) {
    const [existing] = await strapi.entityService.findMany(SPEND_UID, {
      filters: { organization: { id: orgId }, externalKey: r.externalKey }, fields: ['id'], limit: 1,
    });
    if (existing) {
      await strapi.entityService.update(SPEND_UID, existing.id, { data: r });
      updated += 1;
    } else {
      await strapi.entityService.create(SPEND_UID, { data: { ...r, organization: orgId } });
      created += 1;
    }
  }
  return { created, updated };
}

function normalizeAll(list, defaults) {
  const rows = [];
  const errors = [];
  list.forEach((raw, i) => {
    const { row, error } = A.normalizeSpendRow(raw || {}, defaults);
    if (error) errors.push({ row: i + 1, error }); else rows.push(row);
  });
  return { rows, errors };
}

module.exports = {
  async report(ctx) {
    if (!guard(ctx, 'read')) return;
    const orgId = ctx.state.orgId;
    const r = ctx.query.range === 'max' ? { from: await firstDay(orgId), to: todayIso() } : range(ctx);
    if (r.error) return ctx.badRequest(r.error);
    const platform = ctx.query.platform ? A.normalizePlatform(ctx.query.platform) : null;

    const spend = await spendRows(orgId, r.from, r.to);
    const leads = await strapi.entityService.findMany(LEAD_UID, {
      filters: { organization: { id: orgId }, createdAt: { $gte: `${r.from}T00:00:00.000Z`, $lte: `${r.to}T23:59:59.999Z` } },
      fields: ['id', 'status', 'metaAttribution', 'sourceDetails'],
      limit: 50000,
    });
    const deals = [];
    for (const ids of chunks(leads.map((l) => l.id), 400)) {
      const rows = await strapi.entityService.findMany(DEAL_UID, {
        filters: { organization: { id: orgId }, leadCompany: { id: { $in: ids } } },
        fields: ['id', 'stage', 'value'],
        populate: { leadCompany: { fields: ['id'] } },
        limit: 5000,
      });
      for (const d of rows) deals.push({ id: d.id, stage: d.stage, value: d.value, leadId: d.leadCompany?.id ?? null });
    }
    const invoices = [];
    for (const ids of chunks(deals.map((d) => d.id), 400)) {
      const rows = await strapi.entityService.findMany(INVOICE_UID, {
        filters: { deal: { id: { $in: ids } } },
        fields: ['id', 'status', 'total'],
        populate: { deal: { fields: ['id'] } },
        limit: 5000,
      });
      for (const i of rows) invoices.push({ dealId: i.deal?.id ?? null, status: i.status, total: i.total });
    }

    const report = A.buildReport({
      spendRows: spend.map(serialize), leads, deals, invoices, platform,
    });
    const spendDaily = {};
    for (const x of spend) if (!platform || x.platform === platform) spendDaily[x.date] = Math.round(((spendDaily[x.date] || 0) + (Number(x.spend) || 0)) * 100) / 100;
    ctx.body = { data: { from: r.from, to: r.to, platform, spendDaily, ...report } };
  },

  async listSpend(ctx) {
    if (!guard(ctx, 'read')) return;
    const r = range(ctx);
    if (r.error) return ctx.badRequest(r.error);
    const rows = await spendRows(ctx.state.orgId, r.from, r.to);
    ctx.body = { data: rows.slice(0, 1000).map(serialize), meta: { total: rows.length, from: r.from, to: r.to } };
  },

  async addSpend(ctx) {
    if (!guard(ctx, 'write')) return;
    const input = body(ctx);
    const list = Array.isArray(input.rows) ? input.rows : [input];
    if (!list.length || list.length > MAX_ROWS) return ctx.badRequest(`Send between 1 and ${MAX_ROWS} rows.`);
    const { rows, errors } = normalizeAll(list, { source: 'manual', platform: input.platform });
    if (errors.length) return ctx.badRequest(errors[0].error, { errors });
    ctx.body = { data: await upsertRows(ctx.state.orgId, rows) };
  },

  async importCsv(ctx) {
    if (!guard(ctx, 'write')) return;
    const input = body(ctx);
    const text = String(input.csv || '');
    if (!text.trim()) return ctx.badRequest('Paste or upload the CSV text.');
    if (text.length > 2_000_000) return ctx.badRequest('That CSV is too large (2 MB max).');
    const parsed = A.csvToRows(text);
    if (parsed.error) return ctx.badRequest(parsed.error);
    if (parsed.rows.length > MAX_ROWS) return ctx.badRequest(`Import ${MAX_ROWS} rows or fewer at a time.`);
    const { rows, errors } = normalizeAll(parsed.rows, { source: 'csv', platform: input.platform, currency: input.currency });
    // Rows that repeat a day + campaign + ad inside one file add up (exports often split by placement).
    const merged = new Map();
    for (const r of rows) {
      const prev = merged.get(r.externalKey);
      if (prev) { prev.spend += r.spend; prev.impressions += r.impressions; prev.clicks += r.clicks; } else merged.set(r.externalKey, { ...r });
    }
    const result = await upsertRows(ctx.state.orgId, [...merged.values()]);
    ctx.body = { data: { ...result, skipped: errors.length, errors: errors.slice(0, 20) } };
  },

  async removeSpend(ctx) {
    if (!guard(ctx, 'write')) return;
    const id = parseInt(ctx.params.id, 10);
    const [row] = Number.isNaN(id) ? [] : await strapi.entityService.findMany(SPEND_UID, { filters: { id, organization: { id: ctx.state.orgId } }, fields: ['id'], limit: 1 });
    if (!row) return ctx.notFound('Spend row not found.');
    await strapi.entityService.delete(SPEND_UID, row.id);
    ctx.body = { data: { id: row.id, deleted: true } };
  },

  async adapters(ctx) {
    if (!guard(ctx, 'read')) return;
    ctx.body = { data: listAdapters() };
  },

  async sync(ctx) {
    if (!guard(ctx, 'write')) return;
    const input = body(ctx);
    const adapter = getAdapter(String(input.adapter || ''));
    if (!adapter) return ctx.badRequest('Unknown ad source.');
    const r = range(ctx, input);
    if (r.error) return ctx.badRequest(r.error);
    let fetched;
    try {
      fetched = await adapter.fetchSpend({ orgId: ctx.state.orgId, from: r.from, to: r.to });
    } catch (e) {
      if (e?.code === 'NOT_CONFIGURED') return ctx.badRequest(e.message);
      strapi.log.error(`[ad-attribution] ${adapter.key} sync failed: ${e?.message || e}`);
      return ctx.internalServerError('The ad platform could not be reached. Try again later.');
    }
    const { rows, errors } = normalizeAll(fetched.slice(0, 20000), { source: adapter.key });
    ctx.body = { data: { ...(await upsertRows(ctx.state.orgId, rows)), skipped: errors.length } };
  },
};
