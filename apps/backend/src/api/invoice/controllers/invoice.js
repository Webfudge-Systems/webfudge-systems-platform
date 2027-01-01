'use strict';

/**
 * Invoice controller — org-scoped CRUD.
 * Follows the same pattern as deal.js / task.js.
 */

const { createCoreController } = require('@strapi/strapi').factories;
const {
  orgIdFromRelation,
  readListQuery,
  createPopulateSanitizer,
  safeCount,
  resolveEntityPkForRouteParam,
} = require('../../../utils/content-api-helpers');
const { requireInvoiceArea } = require('../../../utils/invoice-access');
const { reserveInvoiceNumber, applyTotals, keepEarlierPaid, refreshInvoiceFromPayments, sendInvoiceEmail } = require('../../../utils/invoice-service');

const { readInvoice } = require('../../../utils/invoice-math');

const { linkParty } = require('../../../utils/invoice-customers');

const UID = 'api::invoice.invoice';

const ALLOWED_POPULATE = new Set([
  'assignedTo',
  'organization',
  'leadCompany',
  'clientAccount',
  'deal',
  'customer',
]);

const sanitizePopulate = createPopulateSanitizer(ALLOWED_POPULATE, [
  'assignedTo',
  'organization',
  'leadCompany',
  'clientAccount',
  'deal',
  'customer',
]);

module.exports = createCoreController(UID, ({ strapi }) => ({
  async find(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'invoices', 'read');
    if (denied) return denied;

    const { query, page, pageSize, sort } = readListQuery(ctx, {
      defaultSort: 'createdAt:desc',
      defaultPageSize: 25,
      maxPageSize: 200,
    });

    const filters = { organization: ctx.state.orgId };
    const extra = query.filters;
    if (extra && typeof extra === 'object' && !Array.isArray(extra)) {
      if (extra.status) filters.status = extra.status;
      if (extra.documentType) filters.documentType = extra.documentType;
      if (extra.deal) filters.deal = extra.deal;
      if (extra.leadCompany) filters.leadCompany = extra.leadCompany;
      if (extra.clientAccount) filters.clientAccount = extra.clientAccount;
      if (extra.customer) filters.customer = extra.customer;
    }

    const results = await strapi.entityService.findMany(UID, {
      filters,
      start: (page - 1) * pageSize,
      limit: pageSize,
      sort,
      populate: sanitizePopulate(query.populate),
    });

    const total = await safeCount(strapi, UID, filters, results.length);
    const pageCount = Math.ceil(Math.max(total, 1) / pageSize);
    return { data: results.map((r) => readInvoice(r)), meta: { pagination: { page, pageSize, pageCount, total } } };
  },

  async findOne(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'invoices', 'read');
    if (denied) return denied;

    const pk = await resolveEntityPkForRouteParam(strapi, UID, ctx.params.id);
    if (pk == null) return ctx.notFound();
    const entry = await strapi.entityService.findOne(UID, pk, {
      populate: [...new Set([...sanitizePopulate(ctx.query?.populate), 'organization'])],
    });
    if (!entry) return ctx.notFound();
    if (orgIdFromRelation(entry.organization) !== ctx.state.orgId) {
      return ctx.forbidden('Access denied');
    }
    return { data: readInvoice(entry) };
  },

  async create(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'invoices', 'write');
    if (denied) return denied;

    const body = ctx.request?.body || {};
    const payload = body.data || body;
    const data = typeof payload === 'object' ? { ...payload } : {};

    data.organization = ctx.state.orgId;
    const problem = await linkParty(strapi, ctx.state.orgId, data);
    if (problem) return ctx.badRequest(problem);
    if (!data.invoiceNumber) data.invoiceNumber = await reserveInvoiceNumber(strapi, ctx.state.orgId);
    Object.assign(data, applyTotals(data));
    if (data.assignedTo == null && ctx.state.user?.id) {
      data.assignedTo = ctx.state.user.id;
    }

    delete data.id;
    delete data.documentId;

    const entry = await strapi.entityService.create(UID, { data });
    return { data: entry };
  },

  async update(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'invoices', 'write');
    if (denied) return denied;

    const pk = await resolveEntityPkForRouteParam(strapi, UID, ctx.params.id);
    if (pk == null) return ctx.notFound();

    const existing = await strapi.entityService.findOne(UID, pk, {
      populate: ['organization'],
    });
    if (!existing) return ctx.notFound();
    if (orgIdFromRelation(existing.organization) !== ctx.state.orgId) {
      return ctx.forbidden('Access denied');
    }

    const body = ctx.request?.body || {};
    const payload = body.data || body;
    const data = typeof payload === 'object' ? { ...payload } : {};
    delete data.organization;
    delete data.amountPaid; // only the payment ledger changes this

    const problem = await linkParty(strapi, ctx.state.orgId, data);
    if (problem) return ctx.badRequest(problem);

    const MONEY = ['lineItems', 'taxRate', 'discount', 'dueDate', 'status'];
    if (!data.invoiceNumber) delete data.invoiceNumber;
    if (MONEY.some((k) => k in data)) {
      const t = applyTotals({ ...existing, ...data });
      Object.assign(data, { subtotal: t.subtotal, total: t.total, balanceDue: t.balanceDue, status: t.status });
    }
    const entry = await strapi.entityService.update(UID, pk, { data });
    return { data: entry };
  },

  async nextNumber(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'invoices', 'read');
    if (denied) return denied;
    const settings = await require('../../../utils/invoice-service').getSettings(strapi, ctx.state.orgId);
    const { formatInvoiceNumber } = require('../../../utils/invoice-math');
    return { data: { invoiceNumber: formatInvoiceNumber(settings?.numberPrefix, settings?.nextNumber || 1) } };
  },

  async duplicate(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'invoices', 'write');
    if (denied) return denied;
    const pk = await resolveEntityPkForRouteParam(strapi, UID, ctx.params.id);
    if (pk == null) return ctx.notFound();
    const src = await strapi.entityService.findOne(UID, pk, { populate: ['organization', 'customer', 'clientAccount'] });
    if (!src || orgIdFromRelation(src.organization) !== ctx.state.orgId) return ctx.notFound();
    const { id, documentId, createdAt, updatedAt, organization, invoiceNumber, ...rest } = src;
    const data = applyTotals({ ...rest, status: 'DRAFT', amountPaid: 0, invoiceDate: new Date().toISOString().slice(0, 10) });
    data.organization = ctx.state.orgId;
    data.customer = src.customer?.id ?? null;
    data.clientAccount = src.clientAccount?.id ?? null;
    data.invoiceNumber = await reserveInvoiceNumber(strapi, ctx.state.orgId);
    return { data: await strapi.entityService.create(UID, { data }) };
  },

  async send(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'invoices', 'write');
    if (denied) return denied;
    const pk = await resolveEntityPkForRouteParam(strapi, UID, ctx.params.id);
    if (pk == null) return ctx.notFound();
    const inv = await strapi.entityService.findOne(UID, pk, { populate: ['organization'] });
    if (!inv || orgIdFromRelation(inv.organization) !== ctx.state.orgId) return ctx.notFound();
    const body = ctx.request?.body?.data || ctx.request?.body || {};
    let result;
    try { result = await sendInvoiceEmail(strapi, inv, { to: body.to, message: body.message, attachment: body.attachment }); } catch (e) { return ctx.badRequest(e.message); }
    const updated = inv.status === 'DRAFT' ? await strapi.entityService.update(UID, pk, { data: { status: 'SENT' } }) : inv;
    return { data: updated, meta: { email: result } };
  },

  async addPayment(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'payments', 'write');
    if (denied) return denied;
    const pk = await resolveEntityPkForRouteParam(strapi, UID, ctx.params.id);
    if (pk == null) return ctx.notFound();
    const inv = await strapi.entityService.findOne(UID, pk, { populate: ['organization'] });
    if (!inv || orgIdFromRelation(inv.organization) !== ctx.state.orgId) return ctx.notFound();
    if (inv.status === 'CANCELLED') return ctx.badRequest('This invoice is cancelled');
    const body = ctx.request?.body?.data || ctx.request?.body || {};
    const amount = Number(body.amount);
    if (!(amount > 0)) return ctx.badRequest('Amount must be greater than zero');
    if (amount > Number(readInvoice(inv).balanceDue || 0) + 0.005) return ctx.badRequest('Amount is more than the balance due');
    await keepEarlierPaid(strapi, inv, ctx.state.orgId);
    await strapi.entityService.create('api::invoice-payment.invoice-payment', {
      data: { amount, paidOn: body.paidOn || new Date().toISOString().slice(0, 10), method: body.method || 'BANK_TRANSFER', reference: body.reference || null, notes: body.notes || null, invoice: pk, organization: ctx.state.orgId },
    });
    return { data: await refreshInvoiceFromPayments(strapi, pk) };
  },

  async removePayment(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'payments', 'manage');
    if (denied) return denied;
    const PAY = 'api::invoice-payment.invoice-payment';
    const pay = await strapi.entityService.findOne(PAY, Number(ctx.params.paymentId), { populate: ['organization', 'invoice'] });
    if (!pay || orgIdFromRelation(pay.organization) !== ctx.state.orgId) return ctx.notFound();
    await strapi.entityService.delete(PAY, pay.id);
    return { data: pay.invoice ? await refreshInvoiceFromPayments(strapi, pay.invoice.id) : null };
  },

  /** One sentence in, the start of an invoice out. Nothing is saved: the editor opens filled in. */
  async draftFromText(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'invoices', 'write');
    if (denied) return denied;
    const body = ctx.request?.body?.data || ctx.request?.body || {};
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) return ctx.badRequest('Describe the invoice in a few words');
    const { draft, by } = await require('../../../utils/invoice-draft').draftFromText(strapi, ctx, text);
    if (!draft.customer && !draft.lines.length) return ctx.badRequest('That could not be read. Try "Website design for Acme, 2 pages at 15,000".');
    return { data: draft, meta: { by } };
  },

  async delete(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    if (!ctx.state.orgId) return ctx.forbidden('No active organization');
    const denied = requireInvoiceArea(ctx, 'invoices', 'manage');
    if (denied) return denied;

    const pk = await resolveEntityPkForRouteParam(strapi, UID, ctx.params.id);
    if (pk == null) return ctx.notFound();

    const existing = await strapi.entityService.findOne(UID, pk, {
      populate: ['organization'],
    });
    if (!existing) return ctx.notFound();
    if (orgIdFromRelation(existing.organization) !== ctx.state.orgId) {
      return ctx.forbidden('Access denied');
    }

    const entry = await strapi.entityService.delete(UID, pk);
    return { data: entry };
  },
}));
