'use strict';

/**
 * Core controller for platform tables that must never serve another tenant's rows, even if a
 * Strapi role gets find/create switched on:
 *  - reads are filtered to the caller's active organization (`orgField`; `allowGlobal` also
 *    returns rows with no organization, e.g. built-in roles),
 *  - writes are refused (`readOnly`): subscriptions, members, roles and invitations are changed
 *    through the /saas and /organizations endpoints, never through the generic REST routes.
 */
const { createCoreController } = require('@strapi/strapi').factories;

function orgScopedController(uid, { orgField = 'organization', allowGlobal = false, global = false } = {}, extra) {
  return createCoreController(uid, ({ strapi }) => {
    const guard = (ctx) => {
      if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
      if (!global && !ctx.state.orgId) return ctx.forbidden('No active organization');
      return null;
    };
    const scope = (ctx) =>
      global ? {} : allowGlobal ? { $or: [{ [orgField]: ctx.state.orgId }, { [orgField]: null }] } : { [orgField]: ctx.state.orgId };
    const denied = (ctx) => ctx.forbidden('Read-only: use the organization endpoints');
    return {
      async find(ctx) {
        const bad = guard(ctx);
        if (bad) return bad;
        ctx.query = { ...ctx.query, filters: { $and: [ctx.query?.filters || {}, scope(ctx)] } };
        return super.find(ctx);
      },
      async findOne(ctx) {
        const bad = guard(ctx);
        if (bad) return bad;
        const row = await strapi.db.query(uid).findOne({ where: { documentId: String(ctx.params.id), ...scope(ctx) } });
        if (!row) return ctx.notFound();
        return super.findOne(ctx);
      },
      create: async (ctx) => guard(ctx) || denied(ctx),
      update: async (ctx) => guard(ctx) || denied(ctx),
      delete: async (ctx) => guard(ctx) || denied(ctx),
      ...(extra ? extra({ strapi }) : {}),
    };
  });
}

module.exports = { orgScopedController };
