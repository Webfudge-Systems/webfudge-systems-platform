'use strict';

/**
 * Fudge Ads API (SaaS only). The session org and user come from jwt-auth; app-access ('ads') has already
 * answered APP_NOT_SUBSCRIBED / APP_LOCKED / APP_READ_ONLY before a handler runs. Each handler names the area it
 * needs, and the role check uses the same area table as apps/ads/lib/roles.js.
 */
const { isSaas } = require('../../../utils/platform');
const { adsCan, resolveRole } = require('../../../utils/ads/roles');
const S = require('../../../utils/ads/service');
const { listProviders } = require('../../../utils/ads/providers');

const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};

const guarded = (area, fn, { status = 200 } = {}) => async (ctx) => {
  if (!isSaas()) return ctx.notFound('Not available');
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
  if (!ctx.state.orgId) return ctx.forbidden('No active organization');
  const role = await resolveRole(ctx);
  if (!adsCan(role, area)) return ctx.forbidden('Your role does not allow this');
  try {
    const out = await fn({ ctx, orgId: ctx.state.orgId, userId: ctx.state.user.id, id: ctx.params.id ? Number(ctx.params.id) : undefined, role });
    ctx.status = status;
    ctx.body = out && out.data !== undefined && out.meta !== undefined ? out : { data: out };
  } catch (e) {
    if (!e.status) throw e;
    const names = { 400: 'BadRequestError', 402: 'PlanLimitError', 404: 'NotFoundError', 409: 'ConflictError', 422: 'UnprocessableEntityError' };
    ctx.status = e.status;
    ctx.body = { data: null, error: { status: e.status, name: names[e.status] || 'Error', message: e.message, details: { code: e.code, ...(e.details || {}) } } };
  }
};

const simple = (kind, area) => ({
  list: guarded(area, ({ ctx, orgId }) => S.list(kind, { orgId, query: ctx.query })),
  create: guarded(`${area}.edit`, ({ ctx, orgId, userId }) => S.createSimple(kind, { orgId, userId, input: body(ctx) }), { status: 201 }),
  update: guarded(`${area}.edit`, ({ ctx, orgId, id }) => S.updateSimple(kind, { orgId, id, input: body(ctx) })),
  remove: guarded(`${area}.edit`, ({ orgId, id }) => S.removeSimple(kind, { orgId, id })),
});
const creatives = simple('creative', 'creatives');
const audiences = simple('audience', 'audiences');

module.exports = {
  overview: guarded('overview', ({ orgId }) => S.overview({ orgId })),
  providers: guarded('overview', () => listProviders()),

  accounts: guarded('overview', ({ orgId }) => S.listAccounts({ orgId })),
  discover: guarded('accounts', ({ ctx, orgId }) => S.discoverAccounts({ orgId, provider: ctx.query.provider })),
  connect: guarded('accounts', ({ ctx, orgId, userId }) => S.connectAccount({ orgId, userId, input: body(ctx) }), { status: 201 }),
  accountUpdate: guarded('accounts', ({ ctx, orgId, id }) => S.updateAccount({ orgId, id, input: body(ctx) })),
  accountSync: guarded('campaigns.edit', ({ orgId, userId, id }) => S.syncAccount({ orgId, userId, id }).then((r) => ({ account: r.account, snapshots: r.snapshots, leads: r.leads }))),
  accountDisconnect: guarded('accounts', ({ orgId, id }) => S.disconnectAccount({ orgId, id })),

  campaignList: guarded('campaigns', ({ ctx, orgId }) => S.list('campaign', { orgId, query: ctx.query })),
  campaignGet: guarded('campaigns', ({ orgId, id }) => S.get('campaign', { orgId, id })),
  campaignCreate: guarded('campaigns.edit', ({ ctx, orgId, userId }) => S.saveCampaign({ orgId, userId, input: body(ctx) }), { status: 201 }),
  campaignUpdate: guarded('campaigns.edit', ({ ctx, orgId, userId, id }) => S.saveCampaign({ orgId, userId, id, input: body(ctx) })),
  campaignRemove: guarded('campaigns.edit', ({ orgId, id }) => S.removeCampaign({ orgId, id })),
  campaignCheck: guarded('campaigns.edit', ({ orgId, id }) => S.checkCampaign({ orgId, id }).then((r) => ({ issues: r.issues }))),
  campaignPublish: guarded('campaigns.edit', ({ orgId, userId, id }) => S.publishCampaign({ orgId, userId, id })),
  campaignPause: guarded('campaigns.edit', ({ orgId, id }) => S.setCampaignStatus({ orgId, id, action: 'pause' })),
  campaignResume: guarded('campaigns.edit', ({ orgId, id }) => S.setCampaignStatus({ orgId, id, action: 'resume' })),
  campaignArchive: guarded('campaigns.edit', ({ orgId, id }) => S.setCampaignStatus({ orgId, id, action: 'archive' })),

  creativeList: creatives.list,
  creativeCreate: creatives.create,
  creativeUpdate: creatives.update,
  creativeRemove: creatives.remove,
  audienceList: audiences.list,
  audienceCreate: audiences.create,
  audienceUpdate: audiences.update,
  audienceRemove: audiences.remove,

  report: guarded('reports', ({ ctx, orgId }) => S.report({ orgId, query: ctx.query })),
  leadList: guarded('leads', ({ ctx, orgId }) => S.list('lead', { orgId, query: ctx.query })),
  leadPush: guarded('leads.push', ({ ctx, orgId, userId }) => S.pushLeads({ orgId, userId, ids: body(ctx).ids })),
};
