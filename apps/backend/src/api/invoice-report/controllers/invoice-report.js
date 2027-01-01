'use strict';

const { requireInvoiceArea } = require('../../../utils/invoice-access');
const { readInvoice } = require('../../../utils/invoice-math');
const { summarize } = require('../../../utils/invoice-report');

module.exports = ({ strapi }) => ({
  async summary(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'invoices', 'read');
    if (denied) return denied;
    const filters = { organization: ctx.state.orgId };
    const [invoices, payments] = await Promise.all([
      strapi.entityService.findMany('api::invoice.invoice', { filters, limit: 5000, fields: ['status', 'documentType', 'total', 'balanceDue', 'dueDate', 'invoiceDate', 'billToName', 'billToCompany', 'lineItems', 'taxRate', 'discount', 'amountPaid'] }),
      strapi.entityService.findMany('api::invoice-payment.invoice-payment', { filters, limit: 5000, fields: ['amount', 'paidOn'] }),
    ]);
    return { data: summarize(invoices.map((i) => readInvoice(i)), payments) };
  },
});
