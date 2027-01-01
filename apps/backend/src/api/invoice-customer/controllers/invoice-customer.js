'use strict';

const { createCoreController } = require('@strapi/strapi').factories;
const { requireInvoiceArea } = require('../../../utils/invoice-access');
const { listCustomers, loadCustomer, saveCustomer, serialize } = require('../../../utils/invoice-customers');

const UID = 'api::invoice-customer.invoice-customer';

module.exports = createCoreController(UID, ({ strapi }) => {
  const guard = (ctx, level) => {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    return requireInvoiceArea(ctx, 'customers', level);
  };
  const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};
  const save = async (ctx, found) => {
    const { data, error } = await saveCustomer(strapi, ctx.state.orgId, ctx.state.user.id, found, body(ctx));
    return error ? ctx.badRequest(error) : { data };
  };

  return {
    /** GET /invoice-customers?q=&filters[status]= — customers, plus Grow clients when the organization has Grow. */
    async find(ctx) {
      const denied = guard(ctx, 'read'); if (denied) return denied;
      const { data, apps } = await listCustomers(strapi, ctx.state.orgId, { q: ctx.query?.q, status: ctx.query?.filters?.status });
      ctx.set('Cache-Control', 'no-store');
      return { data, meta: { apps, pagination: { page: 1, pageSize: data.length, pageCount: 1, total: data.length } } };
    },
    async findOne(ctx) {
      const denied = guard(ctx, 'read'); if (denied) return denied;
      const found = await loadCustomer(strapi, ctx.state.orgId, ctx.params.id);
      if (!found) return ctx.notFound();
      return { data: serialize(found.row, found.client), meta: { grow: found.grow } };
    },
    async create(ctx) {
      const denied = guard(ctx, 'write'); if (denied) return denied;
      return save(ctx, null);
    },
    async update(ctx) {
      const denied = guard(ctx, 'write'); if (denied) return denied;
      const found = await loadCustomer(strapi, ctx.state.orgId, ctx.params.id);
      return found ? save(ctx, found) : ctx.notFound();
    },
    async delete(ctx) {
      const denied = guard(ctx, 'manage'); if (denied) return denied;
      const found = await loadCustomer(strapi, ctx.state.orgId, ctx.params.id);
      if (!found) return ctx.notFound();
      if (found.client) return ctx.badRequest('This customer is also a client. Remove them from Clients in Fudge Grow.');
      await strapi.entityService.delete(UID, found.row.id);
      return { data: { id: String(found.row.id) } };
    },
  };
});
