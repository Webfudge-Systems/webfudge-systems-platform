'use strict';

/**
 * Find leads (Fudge Grow, SaaS only). Logic in utils/prospecting.
 *
 * GET  /crm-prospecting/status                         { enabled, states, sizes, credits? }
 * GET  /crm-prospecting/prospects?page=                saved companies, newest first
 * POST /crm-prospecting/search                         { mode, what, city, state, size } or { searchId } for more results
 * POST /crm-prospecting/prospects/:id/contact          one lookup; uses a lead credit only when a contact is found
 * POST /crm-prospecting/prospects/add                  { ids } → CRM leads
 * POST /crm-prospecting/prospects/:id/dismiss
 * POST /crm-prospecting/prospects/:id/remove-person    { reason: 'opt_out' | 'wrong_person' }
 */

const { isSaas } = require('../../../utils/platform');
const P = require('../../../utils/prospecting');
const { FEATURE, enabledFor, ProspectingError } = require('../../../utils/prospecting/config');
const { requireModuleAccess } = require('../../../utils/rbac');
const { hasFeature, requireFeature } = require('../../../utils/saas-plans');

const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};

/** Signed in, in an org, SaaS, module access. Returns the org id or null (response set). */
function member(ctx, access) {
  if (!isSaas()) return ctx.notFound('Not found') && null;
  if (!ctx.state.user) {
    ctx.unauthorized('Missing or invalid credentials');
    return null;
  }
  if (!ctx.state.orgId) {
    ctx.forbidden('No active organization');
    return null;
  }
  if (requireModuleAccess(ctx, 'crm', 'leads', access)) return null;
  ctx.set('Cache-Control', 'no-store');
  return ctx.state.orgId;
}

/** Wraps an action with every check and turns our errors into API answers. */
const action = (access, fn) => async (ctx) => {
  const orgId = member(ctx, access);
  if (!orgId) return undefined;
  if (!enabledFor(orgId)) return ctx.notFound('Find leads is not available for your organization yet.');
  if (!(await requireFeature(ctx, strapi, FEATURE))) return undefined;
  try {
    return { data: await fn(orgId, ctx, ctx.state.user.id) };
  } catch (e) {
    if (!(e instanceof ProspectingError)) throw e;
    ctx.status = e.status;
    ctx.body = { data: null, error: { status: e.status, name: 'ProspectingError', message: e.message, details: { code: e.code, ...e.details } } };
    return undefined;
  }
};

module.exports = {
  async status(ctx) {
    const orgId = member(ctx, 'read');
    if (!orgId) return undefined;
    if (!enabledFor(orgId)) return { data: { enabled: false } };
    const allowed = await hasFeature(strapi, orgId, FEATURE);
    return { data: { enabled: true, states: P.STATE_NAMES, sizes: P.SIZE_BANDS, credits: allowed ? await P.status(orgId) : null } };
  },
  list: action('read', (orgId, ctx) => P.listProspects(orgId, { page: ctx.query.page })),
  search: action('write', (orgId, ctx, userId) => P.search(orgId, { userId, input: body(ctx) })),
  contact: action('write', (orgId, ctx, userId) => P.findContact(orgId, { userId, id: ctx.params.id })),
  add: action('write', (orgId, ctx, userId) => P.addToCrm(orgId, { userId, ids: body(ctx).ids })),
  dismiss: action('write', (orgId, ctx) => P.dismiss(orgId, ctx.params.id)),
  removePerson: action('write', (orgId, ctx, userId) => P.removePerson(orgId, { userId, id: ctx.params.id, reason: body(ctx).reason })),
};
