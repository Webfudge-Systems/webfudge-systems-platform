'use strict';

const { createCoreController } = require('@strapi/strapi').factories;
const { orgIdFromRelation, readListQuery, safeCount, resolveEntityPkForRouteParam } = require('./content-api-helpers');
const { requireInvoiceArea } = require('./invoice-access');

/**
 * Org-scoped CRUD for an Invoice collection.
 * area: Invoice permission area. filterable: fields clients may filter on. search: fields matched by ?q=.
 */
function createInvoiceCrud(uid, { area, filterable = [], search = [], writeArea = area, populate = [] }) {
  return createCoreController(uid, ({ strapi }) => {
    const guard = (ctx, a, level) => {
      if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
      if (!ctx.state.orgId) return ctx.forbidden('No active organization');
      return requireInvoiceArea(ctx, a, level);
    };
    const owned = async (ctx) => {
      const pk = await resolveEntityPkForRouteParam(strapi, uid, ctx.params.id);
      if (pk == null) return {};
      const entry = await strapi.entityService.findOne(uid, pk, { populate: ['organization', ...populate] });
      if (!entry || orgIdFromRelation(entry.organization) !== ctx.state.orgId) return {};
      return { pk, entry };
    };
    const body = (ctx) => {
      const p = ctx.request?.body?.data || ctx.request?.body || {};
      const d = typeof p === 'object' ? { ...p } : {};
      delete d.id; delete d.documentId; delete d.organization;
      return d;
    };
    return {
      async find(ctx) {
        const denied = guard(ctx, area, 'read'); if (denied) return denied;
        const { query, page, pageSize, sort } = readListQuery(ctx, { defaultSort: 'createdAt:desc', defaultPageSize: 50, maxPageSize: 500 });
        const filters = { organization: ctx.state.orgId };
        const extra = query.filters;
        if (extra && typeof extra === 'object' && !Array.isArray(extra)) {
          for (const k of filterable) if (extra[k] !== undefined) filters[k] = extra[k];
        }
        const q = String(ctx.query?.q || '').trim();
        if (q && search.length) filters.$or = search.map((f) => ({ [f]: { $containsi: q } }));
        const results = await strapi.entityService.findMany(uid, { filters, start: (page - 1) * pageSize, limit: pageSize, sort, populate });
        const total = await safeCount(strapi, uid, filters, results.length);
        return { data: results, meta: { pagination: { page, pageSize, pageCount: Math.ceil(Math.max(total, 1) / pageSize), total } } };
      },
      async findOne(ctx) {
        const denied = guard(ctx, area, 'read'); if (denied) return denied;
        const { entry } = await owned(ctx);
        return entry ? { data: entry } : ctx.notFound();
      },
      async create(ctx) {
        const denied = guard(ctx, writeArea, 'write'); if (denied) return denied;
        const data = body(ctx);
        data.organization = ctx.state.orgId;
        return { data: await strapi.entityService.create(uid, { data }) };
      },
      async update(ctx) {
        const denied = guard(ctx, writeArea, 'write'); if (denied) return denied;
        const { pk } = await owned(ctx);
        if (pk == null) return ctx.notFound();
        return { data: await strapi.entityService.update(uid, pk, { data: body(ctx) }) };
      },
      async delete(ctx) {
        const denied = guard(ctx, writeArea, 'manage'); if (denied) return denied;
        const { pk } = await owned(ctx);
        if (pk == null) return ctx.notFound();
        return { data: await strapi.entityService.delete(uid, pk) };
      },
    };
  });
}

module.exports = { createInvoiceCrud };
