'use strict';

const { canAccess } = require('../../../rbac');
const { MAX_ROWS, parseRange, rangeOut, userLabel, clampLimit, tally, topEntries, num, round2, RANGE_PROPS } = require('./common');

const LEAD_UID = 'api::lead-company.lead-company';
const DEAL_UID = 'api::deal.deal';
const LEAD_STATUSES = ['NEW', 'CONTACTED', 'QUALIFIED', 'LOST', 'CONVERTED'];

const canLeads = (ctx) => canAccess(ctx, 'crm', 'leads', 'read');
const canDeals = (ctx) => canAccess(ctx, 'crm', 'deals', 'read');

module.exports = [
  {
    key: 'grow.leads_summary',
    app: 'crm',
    allowed: canLeads,
    description:
      'Lead counts for a period: how many leads were created, by status and by source, and how many converted. Use for questions like "how many leads in the last 30 days and how many converted".',
    input: { type: 'object', properties: { ...RANGE_PROPS }, additionalProperties: false },
    async run(tc, input) {
      const range = parseRange(input, tc);
      const rows = await tc.strapi.entityService.findMany(LEAD_UID, {
        filters: { organization: tc.orgId, createdAt: { $gte: range.fromIso, $lt: range.toIso } },
        fields: ['status', 'source'],
        limit: MAX_ROWS,
      });
      const byStatus = Object.fromEntries(LEAD_STATUSES.map((s) => [s, 0]));
      for (const [k, v] of Object.entries(tally(rows, (r) => r.status))) byStatus[k] = v;
      const convertedInRange = await tc.strapi.entityService.count(LEAD_UID, {
        filters: { organization: tc.orgId, convertedAt: { $gte: range.fromIso, $lt: range.toIso } },
      });
      const created = rows.length;
      return {
        range: rangeOut(range),
        created,
        capped: created >= MAX_ROWS,
        byStatus,
        bySource: topEntries(tally(rows, (r) => r.source)),
        convertedOfCreated: byStatus.CONVERTED,
        conversionRatePercent: created ? round2((byStatus.CONVERTED / created) * 100) : 0,
        convertedInRange,
        count: created,
      };
    },
  },
  {
    key: 'grow.find_leads',
    app: 'crm',
    allowed: canLeads,
    description: 'Search or list leads (companies) by name or city, status, source or created date. Returns at most 25 leads without phone or email.',
    input: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: 100, description: 'Part of the company name or city.' },
        status: { type: 'string', enum: LEAD_STATUSES },
        source: { type: 'string', maxLength: 60 },
        ...RANGE_PROPS,
        limit: { type: 'integer', minimum: 1, maximum: 25 },
      },
      additionalProperties: false,
    },
    async run(tc, input) {
      const filters = { organization: tc.orgId };
      if (input.status) filters.status = input.status;
      if (input.source) filters.source = { $eqi: input.source };
      if (input.query) filters.$or = [{ companyName: { $containsi: input.query } }, { city: { $containsi: input.query } }];
      if (input.days || input.from || input.to) {
        const range = parseRange(input, tc);
        filters.createdAt = { $gte: range.fromIso, $lt: range.toIso };
      }
      const [rows, total] = await Promise.all([
        tc.strapi.entityService.findMany(LEAD_UID, {
          filters,
          fields: ['companyName', 'status', 'source', 'city', 'score', 'aiScore', 'createdAt'],
          populate: { assignedTo: { fields: ['username', 'firstName', 'lastName'] } },
          sort: 'createdAt:desc',
          limit: clampLimit(input.limit),
        }),
        tc.strapi.entityService.count(LEAD_UID, { filters }),
      ]);
      return {
        total,
        leads: rows.map((r) => ({
          id: r.id,
          company: r.companyName,
          status: r.status,
          source: r.source || null,
          city: r.city || null,
          score: r.aiScore ?? r.score ?? null,
          owner: userLabel(r.assignedTo),
          createdAt: r.createdAt,
        })),
        count: rows.length,
        truncated: total > rows.length,
      };
    },
  },
  {
    key: 'grow.deals_pipeline',
    app: 'crm',
    allowed: canDeals,
    description: 'Deal pipeline: open deals per stage with counts and total value, plus deals won and lost in a period. Private deals of other people are left out.',
    input: { type: 'object', properties: { ...RANGE_PROPS }, additionalProperties: false },
    async run(tc, input) {
      const range = parseRange(input, tc);
      const rows = await tc.strapi.entityService.findMany(DEAL_UID, {
        filters: { organization: tc.orgId },
        fields: ['value', 'stage', 'closedAt', 'visibility'],
        populate: { assignedTo: { fields: ['id'] } },
        limit: MAX_ROWS,
      });
      const seeAll = canAccess(tc.ctx, 'crm', 'deals', 'manage');
      const visible = rows.filter((r) => seeAll || r.visibility !== 'private' || r.assignedTo?.id === tc.user.id);
      const open = {};
      const closed = { won: { count: 0, value: 0 }, lost: { count: 0, value: 0 } };
      const inRange = (d) => d && new Date(d) >= range.from && new Date(d) < range.to;
      for (const r of visible) {
        if (r.stage === 'won' || r.stage === 'lost') {
          if (inRange(r.closedAt)) {
            closed[r.stage].count += 1;
            closed[r.stage].value += num(r.value);
          }
          continue;
        }
        const b = (open[r.stage || 'unknown'] ||= { count: 0, value: 0 });
        b.count += 1;
        b.value += num(r.value);
      }
      for (const b of [...Object.values(open), closed.won, closed.lost]) b.value = round2(b.value);
      return {
        range: rangeOut(range),
        openByStage: open,
        openTotal: { count: Object.values(open).reduce((s, b) => s + b.count, 0), value: round2(Object.values(open).reduce((s, b) => s + b.value, 0)) },
        wonInRange: closed.won,
        lostInRange: closed.lost,
        capped: rows.length >= MAX_ROWS,
        count: visible.length,
      };
    },
  },
];
