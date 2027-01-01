'use strict';

/**
 * GET /crm-analytics?from=YYYY-MM-DD&to=YYYY-MM-DD&ownerId=&departmentId=   (range=max for everything there is)
 * Needs CRM analytics read. Analytics / deals managers see the whole org and can filter by rep or
 * department; everyone else only gets their own numbers.
 */

const { requireModuleAccess, canAccess } = require('../../../utils/rbac');
const { buildAnalytics, departmentMemberIds } = require('../../../utils/crm-analytics');
const { hasFeature } = require('../../../utils/saas-plans');

const DAY = 86400000;
const MAX_RANGE_DAYS = 3660;

function parseDay(v, endOfDay) {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return null;
  const d = new Date(`${v}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

module.exports = {
  async report(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireModuleAccess(ctx, 'crm', 'analytics', 'read');
    if (denied) return denied;

    const q = ctx.query || {};
    const to = parseDay(q.to, true) || new Date();
    const from = q.range === 'max' ? null : parseDay(q.from, false) || new Date(to.getTime() - 30 * DAY);
    if (from && from > to) return ctx.badRequest('"from" must be before "to"');
    if (from && (to - from) / DAY > MAX_RANGE_DAYS) return ctx.badRequest('Pick a range of ten years or less');

    const teamView = canAccess(ctx, 'crm', 'analytics', 'manage') || canAccess(ctx, 'crm', 'deals', 'manage');
    let ownerIds = null;
    if (!teamView) {
      ownerIds = [Number(ctx.state.user.id)];
    } else if (q.ownerId) {
      const id = parseInt(q.ownerId, 10);
      if (Number.isNaN(id)) return ctx.badRequest('Invalid ownerId');
      ownerIds = [id];
    } else if (q.departmentId) {
      const id = parseInt(q.departmentId, 10);
      if (Number.isNaN(id)) return ctx.badRequest('Invalid departmentId');
      ownerIds = await departmentMemberIds(strapi, ctx.state.orgId, id);
    }

    const data = await buildAnalytics(strapi, { orgId: ctx.state.orgId, from, to, ownerIds });
    // SaaS: the weighted forecast is a Grow Business feature (G16). Other plans get the rest of the report.
    const lockedFeatures = [];
    if (!(await hasFeature(strapi, ctx.state.orgId, 'crm.forecast'))) {
      data.forecast = null;
      data.summary.weightedValue = null;
      lockedFeatures.push('crm.forecast');
    }
    ctx.set('Cache-Control', 'no-store');
    return { data, meta: { teamView, scope: ownerIds ? (teamView ? 'filtered' : 'own') : 'org', lockedFeatures } };
  },
};
