'use strict';

/**
 * Meta Conversions API settings + event log (G21). SaaS only: 404 on Internal.
 *   GET  /crm-meta/capi               settings (never the token) + mappable triggers
 *   PUT  /crm-meta/capi               pixel id, token (write-only), test code, currency, mapping, enabled
 *   POST /crm-meta/capi/test          send a test event (needs a test event code)
 *   GET  /crm-meta/capi/events        recent event log of this org
 *   POST /crm-meta/capi/events/:id/retry
 */

const { createCoreController } = require('@strapi/strapi').factories;
const { isSaas } = require('../../../utils/platform');
const { requireAppSettingsManage } = require('../../../utils/rbac');
const { getConnection, CONNECTION_UID, metaConfig } = require('../../../utils/meta-lead-ads');
const { leadStatusKeys } = require('../../../utils/crm-pipeline');
const capi = require('../../../utils/meta-capi');

function guard(ctx, { manage = true } = {}) {
  if (!isSaas()) {
    ctx.status = 404;
    ctx.body = { data: null, error: { status: 404, name: 'NotFoundError', message: 'Not Found' } };
    return false;
  }
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials'), false;
  if (!ctx.state.orgId) return ctx.forbidden('No active organization'), false;
  if (manage && requireAppSettingsManage(ctx)) return false;
  return true;
}

async function statusList(strapi, orgId) {
  const keys = await leadStatusKeys(strapi, orgId);
  return keys.map((key) => ({ key, label: key }));
}

module.exports = createCoreController(capi.EVENT_UID, ({ strapi }) => ({
  async settings(ctx) {
    if (!guard(ctx, { manage: false })) return;
    const row = await getConnection(strapi, ctx.state.orgId);
    ctx.body = { data: capi.publicSettings(row, await statusList(strapi, ctx.state.orgId)) };
  },

  async saveSettings(ctx) {
    if (!guard(ctx)) return;
    const orgId = ctx.state.orgId;
    const row = await getConnection(strapi, orgId);
    if (!row) return ctx.badRequest('Connect Meta Lead Ads first (Settings → Meta Lead Ads).');
    const body = ctx.request.body?.data || ctx.request.body || {};
    const parsed = capi.parseSettingsInput(body, metaConfig());
    if (parsed.error) {
      if (parsed.status === 503) {
        ctx.status = 503;
        ctx.body = { data: null, error: { status: 503, name: 'NotConfigured', message: parsed.error } };
        return;
      }
      return ctx.badRequest(parsed.error);
    }
    const next = { ...row, ...parsed.data };
    if (next.capiEnabled && (!next.capiPixelId || !next.capiTokenEnc)) {
      return ctx.badRequest('Add the dataset (pixel) id and the Conversions API access token before turning this on.');
    }
    await strapi.entityService.update(CONNECTION_UID, row.id, { data: parsed.data });
    const fresh = await getConnection(strapi, orgId);
    ctx.body = { data: capi.publicSettings(fresh, await statusList(strapi, orgId)) };
  },

  async sendTest(ctx) {
    if (!guard(ctx)) return;
    const orgId = ctx.state.orgId;
    const row = await getConnection(strapi, orgId);
    if (!capi.isConfigured(row)) return ctx.badRequest('Save the dataset id and access token, and turn the integration on first.');
    try {
      const result = await capi.sendTestEvent(strapi, row, orgId);
      ctx.body = { data: capi.publicEvent(result) };
    } catch (e) {
      if (e.code === 'NO_TEST_CODE') return ctx.badRequest(e.message);
      throw e;
    }
  },

  async events(ctx) {
    if (!guard(ctx, { manage: false })) return;
    const rows = await strapi.entityService.findMany(capi.EVENT_UID, {
      filters: { organization: ctx.state.orgId },
      sort: { createdAt: 'desc' },
      limit: 100,
    });
    ctx.body = { data: rows.map(capi.publicEvent) };
  },

  async retry(ctx) {
    if (!guard(ctx)) return;
    const orgId = ctx.state.orgId;
    const row = await strapi.entityService.findOne(capi.EVENT_UID, ctx.params.id, { populate: { organization: { fields: ['id'] } } });
    if (!row || Number(row.organization?.id) !== Number(orgId)) return ctx.notFound();
    if (row.status === 'sent') return ctx.badRequest('This event was already sent.');
    const conn = await getConnection(strapi, orgId);
    if (!capi.isConfigured(conn)) return ctx.badRequest('Turn the integration on first.');
    ctx.body = { data: capi.publicEvent(await capi.retryRow(strapi, conn, row)) };
  },
}));
