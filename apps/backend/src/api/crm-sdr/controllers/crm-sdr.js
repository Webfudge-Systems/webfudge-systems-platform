'use strict';

/**
 * G12 AI SDR (SaaS only, 404 on Internal). Logic in utils/grow-sdr.
 *
 * GET  /crm-sdr/settings            settings + options (templates, booking pages, lead fields, plan/AI state)  (leads read)
 * PUT  /crm-sdr/settings            save settings                                                              (CRM settings manage; turning it on needs the Business plan + AI)
 * GET  /crm-sdr/overview            counts, median first-reply time, recent runs                               (leads read)
 * GET  /crm-sdr/leads/:id           the lead's SDR run + timeline events                                       (leads read)
 * POST /crm-sdr/leads/:id/start     start the SDR on a lead by hand                                            (leads write)
 * POST /crm-sdr/runs/:id/approve|reject|stop                                                                   (leads write)
 */
const { isSaas } = require('../../../utils/platform');
const { requireModuleAccess } = require('../../../utils/rbac');
const { requireFeature, hasFeature } = require('../../../utils/saas-plans');
const ai = require('../../../utils/ai');
const sdr = require('../../../utils/grow-sdr');

const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};
const intId = (v) => {
  const n = parseInt(String(v), 10);
  return Number.isNaN(n) || n <= 0 ? null : n;
};

function guard(ctx, moduleKey, level) {
  if (!isSaas()) return ctx.notFound(), false;
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials'), false;
  if (!ctx.state.orgId) return ctx.forbidden('No active organization'), false;
  return !requireModuleAccess(ctx, 'crm', moduleKey, level);
}

function fail(ctx, e) {
  if (!e?.status || e.status >= 500) throw e;
  ctx.status = e.status;
  ctx.body = { data: null, error: { status: e.status, name: 'SdrError', message: e.message, details: { code: e.code } } };
}

async function options(orgId) {
  const q = (uid) => strapi.db.query(uid);
  const templates = await strapi.db.query('api::connect.wa-template').findMany({ where: { organization: orgId, status: 'approved' }, populate: { channel: true }, orderBy: { id: 'asc' }, limit: 100 }).catch(() => []);
  const pages = await q('api::crm-cadence.crm-booking-page').findMany({ where: { organization: orgId, enabled: true }, populate: { user: true }, orderBy: { id: 'asc' }, limit: 50 }).catch(() => []);
  return {
    templates: templates.map((t) => ({ id: t.id, name: t.name, language: t.language, category: t.category, channel: t.channel?.name || null })),
    bookers: pages.filter((p) => p.user).map((p) => ({ userId: p.user.id, name: [p.user.firstName, p.user.lastName].filter(Boolean).join(' ') || p.user.username, slug: p.slug })),
    fields: Object.entries(sdr.settings.FIELDS).map(([key, v]) => ({ key, label: v.label })),
  };
}

module.exports = {
  async getSettings(ctx) {
    if (!guard(ctx, 'leads', 'read')) return;
    const orgId = ctx.state.orgId;
    ctx.body = {
      data: await sdr.getSettings(orgId),
      meta: { ...(await options(orgId)), planIncluded: await hasFeature(strapi, orgId, sdr.FEATURE), aiEnabled: ai.aiEnabled() && ai.providerConfigured() },
    };
  },

  async putSettings(ctx) {
    if (!guard(ctx, 'settings', 'manage')) return;
    const patch = body(ctx);
    if (patch.enabled === true) {
      if (!(await requireFeature(ctx, strapi, sdr.FEATURE))) return;
      if (!ai.requireAiEnabled(ctx)) return;
    }
    ctx.body = { data: await sdr.saveSettings(ctx.state.orgId, patch) };
  },

  async overview(ctx) {
    if (!guard(ctx, 'leads', 'read')) return;
    ctx.body = { data: await sdr.overview(ctx.state.orgId) };
  },

  async leadView(ctx) {
    if (!guard(ctx, 'leads', 'read')) return;
    const id = intId(ctx.params.id);
    const lead = id && (await strapi.db.query('api::lead-company.lead-company').findOne({ where: { id, organization: ctx.state.orgId }, select: ['id'] }));
    if (!lead) return ctx.notFound('Lead not found');
    ctx.body = { data: await sdr.leadView(ctx.state.orgId, id) };
  },

  async start(ctx) {
    if (!guard(ctx, 'leads', 'write')) return;
    if (!(await requireFeature(ctx, strapi, sdr.FEATURE))) return;
    if (!ai.requireAiEnabled(ctx)) return;
    const id = intId(ctx.params.id);
    const lead = id && (await strapi.db.query('api::lead-company.lead-company').findOne({ where: { id, organization: ctx.state.orgId }, select: ['id'] }));
    if (!lead) return ctx.notFound('Lead not found');
    const out = await sdr.trigger({ orgId: ctx.state.orgId, leadCompanyId: id, manual: true });
    if (out.skipped) {
      const msg = { disabled: 'Turn the AI SDR on in settings first.', no_phone: 'This lead has no phone number.', no_connect: 'Add Fudge Connect to message on WhatsApp.', no_channel: 'Connect a WhatsApp number in Fudge Connect first.', prospect: 'This lead was found by Find leads and has not contacted you, so the AI SDR cannot message them.', already_started: 'The AI SDR is already working on this lead.', ai_unavailable: 'Fudge Nexa is not available.' }[out.skipped] || `Could not start (${out.skipped}).`;
      return fail(ctx, Object.assign(new Error(msg), { status: 409, code: out.skipped }));
    }
    ctx.status = 201;
    ctx.body = { data: await sdr.leadView(ctx.state.orgId, id) };
  },

  async approve(ctx) {
    if (!guard(ctx, 'leads', 'write')) return;
    try {
      ctx.body = { data: await sdr.approve({ orgId: ctx.state.orgId, runId: intId(ctx.params.id), userId: ctx.state.user.id }) };
    } catch (e) {
      fail(ctx, e);
    }
  },

  async reject(ctx) {
    if (!guard(ctx, 'leads', 'write')) return;
    try {
      ctx.body = { data: await sdr.reject({ orgId: ctx.state.orgId, runId: intId(ctx.params.id), userId: ctx.state.user.id }) };
    } catch (e) {
      fail(ctx, e);
    }
  },

  async stop(ctx) {
    if (!guard(ctx, 'leads', 'write')) return;
    try {
      ctx.body = { data: await sdr.stopManually({ orgId: ctx.state.orgId, runId: intId(ctx.params.id), userId: ctx.state.user.id }) };
    } catch (e) {
      fail(ctx, e);
    }
  },
};
