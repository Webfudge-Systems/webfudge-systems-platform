'use strict';

/**
 * Find leads (Fudge Grow, SaaS only). Logic in utils/prospecting.
 *
 * GET  /crm-prospecting/status                         { enabled, states, sizes, funding, credits?, packs? }
 * GET  /crm-prospecting/prospects?page=                saved companies, newest first
 * POST /crm-prospecting/search                         { mode, what, city, state, size, funding, include, exclude, foundedFrom, foundedTo } or { searchId } for more results
 * POST /crm-prospecting/prospects/:id/contact          one lookup; uses a lead credit only when a contact is found
 * POST /crm-prospecting/credits/checkout               { pack } → Razorpay order (admins); confirm with POST /billing/verify
 * POST /crm-prospecting/prospects/add                  { ids } → CRM leads
 * POST /crm-prospecting/prospects/:id/dismiss
 * POST /crm-prospecting/prospects/:id/remove-person    { reason: 'opt_out' | 'wrong_person' }
 */

const { isSaas } = require('../../../utils/platform');
const P = require('../../../utils/prospecting');
const { FEATURE, isEnabled, ProspectingError } = require('../../../utils/prospecting/config');
const packs = require('../../../utils/prospecting/packs');
const { getMembership, isAdminMembership } = require('../../../utils/saas-org');
const razorpay = require('../../../utils/razorpay');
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
  if (!isEnabled()) return ctx.notFound('Find leads is not available yet.');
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

async function isOrgAdmin(ctx, orgId) {
  const membership = await getMembership(strapi, ctx.state.user.id, orgId);
  return Boolean(membership) && isAdminMembership(membership, ctx.state.user.id);
}

module.exports = {
  async status(ctx) {
    const orgId = member(ctx, 'read');
    if (!orgId) return undefined;
    if (!isEnabled()) return { data: { enabled: false } };
    const allowed = await hasFeature(strapi, orgId, FEATURE);
    return {
      data: {
        enabled: true,
        states: P.STATE_NAMES,
        sizes: P.SIZES,
        funding: P.FUNDING,
        credits: allowed ? await P.status(orgId) : null,
        packs: allowed && (await isOrgAdmin(ctx, orgId)) ? await packs.availablePacks(orgId) : [],
        testPayments: razorpay.isTestMode(),
      },
    };
  },
  list: action('read', (orgId, ctx) => P.listProspects(orgId, { page: ctx.query.page })),
  search: action('write', (orgId, ctx, userId) => P.search(orgId, { userId, input: body(ctx) })),
  contact: action('write', (orgId, ctx, userId) => P.findContact(orgId, { userId, id: ctx.params.id })),
  checkout: action('read', async (orgId, ctx) => {
    if (!(await isOrgAdmin(ctx, orgId))) throw new ProspectingError('Only organization admins can buy lead credits.', 'ADMIN_ONLY', 403);
    return packs.createOrder(orgId, { user: ctx.state.user, packId: body(ctx).pack });
  }),
  add: action('write', (orgId, ctx, userId) => P.addToCrm(orgId, { userId, ids: body(ctx).ids })),
  dismiss: action('write', (orgId, ctx) => P.dismiss(orgId, ctx.params.id)),
  removePerson: action('write', (orgId, ctx, userId) => P.removePerson(orgId, { userId, id: ctx.params.id, reason: body(ctx).reason })),
};
