'use strict';

const { createCoreController } = require('@strapi/strapi').factories;
const { invoiceCan } = require('../../../utils/invoice-roles');
const { requireInvoiceArea, invoiceRoleOf } = require('../../../utils/invoice-access');

const UID = 'api::invoice-setting.invoice-setting';
const EDITABLE = ['businessName', 'businessEmail', 'businessPhone', 'businessAddress', 'gstin', 'pan', 'logoUrl', 'numberPrefix', 'nextNumber', 'defaultCurrency', 'defaultTaxRate', 'defaultTaxLabel', 'defaultDueDays', 'defaultNotes', 'defaultTerms', 'showSignature', 'bankName', 'accountName', 'accountNumber', 'ifsc', 'upiId', 'website', 'pdfTemplate', 'pdfAccent'];

async function loadOrCreate(strapi, orgId) {
  const [row] = await strapi.entityService.findMany(UID, { filters: { organization: orgId }, limit: 1 });
  if (row) return row;
  const org = await strapi.entityService.findOne('api::organization.organization', orgId, { fields: ['name', 'email', 'phone'] }).catch(() => null);
  return strapi.entityService.create(UID, { data: { organization: orgId, businessName: org?.name || null, businessEmail: org?.email || null, businessPhone: org?.phone || null } });
}

module.exports = createCoreController(UID, ({ strapi }) => ({
  async me(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'invoices', 'read');
    if (denied) return denied;
    const { billingApps } = require('../../../utils/invoice-customers');
    return { data: await loadOrCreate(strapi, ctx.state.orgId), meta: { canEdit: invoiceCan(invoiceRoleOf(ctx), 'settings'), apps: await billingApps(strapi, ctx.state.orgId) } };
  },
  async saveMe(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'settings', 'write');
    if (denied) return denied;
    const row = await loadOrCreate(strapi, ctx.state.orgId);
    const src = ctx.request?.body?.data || ctx.request?.body || {};
    const data = {};
    for (const k of EDITABLE) if (src[k] !== undefined) data[k] = src[k];
    return { data: await strapi.entityService.update(UID, row.id, { data }) };
  },
}));
