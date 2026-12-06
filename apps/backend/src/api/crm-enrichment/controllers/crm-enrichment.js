'use strict';

/**
 * Data enrichment agent + duplicate scan (G25), SaaS only. Logic in utils/enrichment.
 *
 * POST /crm-enrichment/gstin/lookup          { gstin } → { valid, state, fields } (no write: the form fills itself)
 * GET  /crm-enrichment/lead/:id              { enrichment, labels, aiEnabled }                (no lookups)
 * POST /crm-enrichment/lead/:id/run          { gstin?, website?, linkedin?: { url?, size?, industry? } } → suggestions
 * POST /crm-enrichment/lead/:id/apply        { fields: { city: { value? }, ... } } → agent action (undo: POST /ai/actions/:id/undo)
 * POST /crm-enrichment/lead/:id/dismiss      { field }
 * GET  /crm-enrichment/duplicates            latest nightly report
 * POST /crm-enrichment/duplicates/run        scan now
 * POST /crm-enrichment/duplicates/:groupId/dismiss
 */

const { isSaas } = require('../../../utils/platform');
const ai = require('../../../utils/ai');
const E = require('../../../utils/enrichment');
const dedupe = require('../../../utils/enrichment/dedupe');
const { lookupGstin } = require('../../../utils/enrichment/gstin');
const { actorFromCtx } = require('../../../utils/ai/actions');
const { requireModuleAccess } = require('../../../utils/rbac');
const { requireFeature } = require('../../../utils/saas-plans');

const FEATURE = 'crm.enrichment';
const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};

/** Signed in, in an org, SaaS, module access and plan feature. Returns the org id or null (response set). */
async function gate(ctx, module, access) {
  if (!isSaas()) {
    ctx.notFound('Not found');
    return null;
  }
  if (!ctx.state.user) {
    ctx.unauthorized('Missing or invalid credentials');
    return null;
  }
  if (!ctx.state.orgId) {
    ctx.forbidden('No active organization');
    return null;
  }
  if (requireModuleAccess(ctx, 'crm', module, access)) return null;
  if (!(await requireFeature(ctx, strapi, FEATURE))) return null;
  return ctx.state.orgId;
}

const fail = (ctx, err) => ai.sendAiError(ctx, err);

module.exports = {
  async gstinLookup(ctx) {
    if (!(await gate(ctx, 'leads', 'read'))) return;
    try {
      const out = await lookupGstin(body(ctx).gstin);
      if (!out.valid) return ctx.badRequest(out.reason);
      return { data: { gstin: out.gstin, state: out.state, stateCode: out.stateCode, source: out.source, found: Boolean(out.details), fields: out.fields, details: out.details } };
    } catch (err) {
      strapi.log.warn(`[enrichment] gstin lookup: ${err.code || ''} ${err.message}`);
      return ctx.badGateway('The GSTIN lookup service did not answer. Try again later.');
    }
  },

  async show(ctx) {
    const orgId = await gate(ctx, 'leads', 'read');
    if (!orgId) return;
    const lead = await E.loadLead(strapi, orgId, ctx.params.id);
    if (!lead) return ctx.notFound('Record not found');
    ctx.set('Cache-Control', 'no-store');
    return { data: { enrichment: lead.enrichment || null, labels: E.LABELS, aiEnabled: ai.aiEnabled() } };
  },

  async run(ctx) {
    const orgId = await gate(ctx, 'leads', 'write');
    if (!orgId) return;
    const b = body(ctx);
    try {
      const out = await E.runEnrichment(strapi, {
        orgId,
        userId: ctx.state.user.id,
        leadId: ctx.params.id,
        input: { gstin: b.gstin, website: b.website, linkedin: b.linkedin },
        aiEnabled: ai.aiEnabled(),
      });
      return { data: { ...out, credits: ai.aiEnabled() ? await ai.creditStatus(strapi, orgId) : null } };
    } catch (err) {
      return fail(ctx, err);
    }
  },

  async apply(ctx) {
    const orgId = await gate(ctx, 'leads', 'write');
    if (!orgId) return;
    try {
      return { data: await E.applyEnrichment(strapi, { orgId, actor: actorFromCtx(ctx), leadId: ctx.params.id, fields: body(ctx).fields || {} }) };
    } catch (err) {
      return fail(ctx, err);
    }
  },

  async dismiss(ctx) {
    const orgId = await gate(ctx, 'leads', 'write');
    if (!orgId) return;
    try {
      return { data: { enrichment: await E.dismissEnrichment(strapi, { orgId, leadId: ctx.params.id, field: body(ctx).field }) } };
    } catch (err) {
      return fail(ctx, err);
    }
  },

  async duplicates(ctx) {
    const orgId = await gate(ctx, 'leads', 'read');
    if (!orgId) return;
    const r = await dedupe.latestReport(strapi, orgId);
    ctx.set('Cache-Control', 'no-store');
    return { data: r ? { runDate: r.runDate, scanned: r.scanned, groupCount: r.groupCount, groups: r.groups || [], trigger: r.trigger } : null };
  },

  async runDuplicates(ctx) {
    const orgId = await gate(ctx, 'leads', 'write');
    if (!orgId) return;
    const r = await dedupe.runScan(strapi, orgId, { trigger: 'manual' });
    return { data: { runDate: r.runDate, scanned: r.scanned, groupCount: r.groupCount, groups: r.groups || [], trigger: r.trigger } };
  },

  async dismissDuplicate(ctx) {
    const orgId = await gate(ctx, 'leads', 'write');
    if (!orgId) return;
    await dedupe.dismissGroup(strapi, orgId, ctx.params.groupId);
    return { data: { dismissed: ctx.params.groupId } };
  },
};
