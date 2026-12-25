'use strict';

const { canAccess } = require('../../../rbac');
const { invoiceRoleOf } = require('../../../invoice-access');
const { invoiceCan } = require('../../../invoice-roles');
const { MAX_ROWS, parseRange, rangeOut, clampLimit, tally, num, round2, RANGE_PROPS } = require('./common');

const UID = 'api::invoice.invoice';
const STATUSES = ['DRAFT', 'SENT', 'PAID', 'OVERDUE', 'CANCELLED', 'PARTIAL'];

// Same rule as requireInvoiceArea(ctx, 'invoices', 'read'), without answering the request.
const canInvoices = (ctx) => invoiceCan(invoiceRoleOf(ctx), 'invoices') || canAccess(ctx, 'crm', 'client_invoices', 'read');

const todayIso = () => new Date().toISOString().slice(0, 10);

/** OVERDUE status, or sent / part-paid with a due date in the past. */
const isOverdue = (r, today) => r.status === 'OVERDUE' || ((r.status === 'SENT' || r.status === 'PARTIAL') && r.dueDate && String(r.dueDate).slice(0, 10) < today);

module.exports = [
  {
    key: 'invoice.summary',
    app: 'invoice',
    allowed: canInvoices,
    description: 'Invoice totals for a period (by invoice date): count and amount by status, amount paid, outstanding balance and what is overdue. Credit notes, receipts and proformas are left out.',
    input: { type: 'object', properties: { ...RANGE_PROPS }, additionalProperties: false },
    async run(tc, input) {
      const range = parseRange(input, tc);
      const rows = await tc.strapi.entityService.findMany(UID, {
        filters: { organization: tc.orgId, documentType: 'INVOICE', invoiceDate: { $gte: range.fromIso.slice(0, 10), $lte: range.toIso.slice(0, 10) } },
        fields: ['status', 'total', 'amountPaid', 'balanceDue', 'dueDate', 'currency'],
        limit: MAX_ROWS,
      });
      const today = todayIso();
      const byStatus = {};
      let invoiced = 0;
      let paid = 0;
      let outstanding = 0;
      let overdueAmount = 0;
      let overdueCount = 0;
      for (const r of rows) {
        const b = (byStatus[r.status] ||= { count: 0, total: 0 });
        b.count += 1;
        b.total += num(r.total);
        if (r.status === 'CANCELLED' || r.status === 'DRAFT') continue;
        invoiced += num(r.total);
        paid += num(r.amountPaid);
        if (r.status !== 'PAID') outstanding += num(r.balanceDue);
        if (isOverdue(r, today)) {
          overdueCount += 1;
          overdueAmount += num(r.balanceDue);
        }
      }
      for (const b of Object.values(byStatus)) b.total = round2(b.total);
      return {
        range: rangeOut(range),
        invoiceCount: rows.length,
        capped: rows.length >= MAX_ROWS,
        byStatus,
        invoicedTotal: round2(invoiced),
        paidTotal: round2(paid),
        outstandingBalance: round2(outstanding),
        overdue: { count: overdueCount, amount: round2(overdueAmount) },
        currencies: Object.keys(tally(rows, (r) => r.currency)),
        count: rows.length,
      };
    },
  },
  {
    key: 'invoice.find_invoices',
    app: 'invoice',
    allowed: canInvoices,
    description: 'Search or list invoices by number or customer name, status, date or overdue only. Returns at most 25 invoices with totals, no addresses or line items.',
    input: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: 100, description: 'Part of the invoice number or customer name.' },
        status: { type: 'string', enum: STATUSES },
        overdueOnly: { type: 'boolean' },
        ...RANGE_PROPS,
        limit: { type: 'integer', minimum: 1, maximum: 25 },
      },
      additionalProperties: false,
    },
    async run(tc, input) {
      const filters = { organization: tc.orgId, documentType: 'INVOICE' };
      if (input.status) filters.status = input.status;
      if (input.query) filters.$or = [{ invoiceNumber: { $containsi: input.query } }, { billToName: { $containsi: input.query } }, { billToCompany: { $containsi: input.query } }];
      if (input.days || input.from || input.to) {
        const range = parseRange(input, tc);
        filters.invoiceDate = { $gte: range.fromIso.slice(0, 10), $lte: range.toIso.slice(0, 10) };
      }
      const fields = ['invoiceNumber', 'status', 'invoiceDate', 'dueDate', 'total', 'balanceDue', 'currency', 'billToName', 'billToCompany'];
      const today = todayIso();
      let rows = await tc.strapi.entityService.findMany(UID, { filters, fields, sort: 'invoiceDate:desc', limit: input.overdueOnly ? MAX_ROWS : clampLimit(input.limit) });
      let total = rows.length;
      if (input.overdueOnly) {
        rows = rows.filter((r) => isOverdue(r, today));
        total = rows.length;
      } else {
        total = await tc.strapi.entityService.count(UID, { filters });
      }
      const limit = clampLimit(input.limit);
      const shown = rows.slice(0, limit);
      return {
        total,
        invoices: shown.map((r) => ({ id: r.id, number: r.invoiceNumber, customer: r.billToCompany || r.billToName || null, status: r.status, invoiceDate: r.invoiceDate, dueDate: r.dueDate || null, total: num(r.total), balanceDue: num(r.balanceDue), currency: r.currency || null, overdue: isOverdue(r, today) })),
        count: shown.length,
        truncated: total > shown.length,
      };
    },
  },
];
