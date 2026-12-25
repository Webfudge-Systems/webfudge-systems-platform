'use strict';

/**
 * invoice.create_draft: a DRAFT invoice only. Reuses the invoice controller's creation logic
 * (reserveInvoiceNumber + applyTotals). It is never sent: no email, no payment, no status change,
 * and `status` is not an input. Sending stays a separate, human action in Fudge Invoice.
 */

const { AiError } = require('@webfudge/ai');
const { hasWrite, appIsFull, orgRecord, undoWindowMs, sameInstant, invalid } = require('./common');
const { canAccess } = require('../../../../rbac');
const { invoiceCan } = require('../../../../invoice-roles');
const { invoiceRoleOf } = require('../../../../invoice-access');
const { reserveInvoiceNumber, applyTotals } = require('../../../../invoice-service');
const { computeTotals } = require('../../../../invoice-math');

const INVOICE_UID = 'api::invoice.invoice';
const ORG_UID = 'api::organization.organization';
const LEAD_UID = 'api::lead-company.lead-company';
const CLIENT_UID = 'api::client-account.client-account';

const schema = {
  properties: {
    billToName: { type: 'string', required: true, maxLength: 160, description: 'Customer name' },
    billToCompany: { type: 'string', maxLength: 160 },
    billToEmail: { type: 'string', format: 'email', maxLength: 160 },
    billToPhone: { type: 'string', maxLength: 40 },
    currency: { type: 'string', format: 'currency', default: 'INR' },
    invoiceDate: { type: 'string', format: 'date', description: 'YYYY-MM-DD, defaults to today' },
    dueDate: { type: 'string', format: 'date', description: 'YYYY-MM-DD' },
    lineItems: {
      type: 'array',
      required: true,
      minItems: 1,
      maxItems: 20,
      items: {
        type: 'object',
        properties: {
          description: { type: 'string', required: true, maxLength: 200 },
          quantity: { type: 'number', required: true, min: 0.01, max: 1000000 },
          rate: { type: 'number', required: true, min: 0, max: 100000000 },
          taxRate: { type: 'number', min: 0, max: 100 },
        },
      },
    },
    taxRate: { type: 'number', min: 0, max: 100, description: 'Invoice-level tax percent' },
    discount: { type: 'number', min: 0, max: 100000000, description: 'Flat discount amount' },
    notes: { type: 'string', maxLength: 1000 },
    leadCompanyId: { type: 'integer', min: 1 },
    clientAccountId: { type: 'integer', min: 1 },
  },
};

module.exports = (strapi) => ({
  key: 'invoice.create_draft',
  action: 'invoice.invoice.create_draft',
  app: 'invoice',
  label: 'create a draft invoice',
  permission: { app: 'crm', module: 'client_invoices', access: 'write' }, // plus Invoice-role check below
  description: 'Propose a DRAFT invoice. It is never sent to the customer. Nothing is created until the user confirms the card shown in chat.',
  schema,

  /** Same rule as POST /invoices (requireInvoiceArea): an Invoice role with access, or Grow client_invoices write. */
  async canWrite(actor, _input, orgId) {
    const ctx = actor.ctx;
    const ok = invoiceCan(invoiceRoleOf(ctx), 'invoices') || hasWrite(actor, 'crm', 'client_invoices');
    return ok && (await appIsFull(strapi, orgId, 'invoice'));
  },

  async preview(input, { orgId }) {
    const refs = await resolveRefs(strapi, input, orgId);
    const totals = computeTotals({ lineItems: input.lineItems, taxRate: input.taxRate, discount: input.discount });
    const money = (n) => `${input.currency || 'INR'} ${n.toFixed(2)}`;
    return {
      title: 'Draft invoice',
      summary: `Create a draft invoice for ${input.billToName} totalling ${money(totals.total)}`,
      fields: [
        ['Customer', [input.billToName, input.billToCompany].filter(Boolean).join(', ')],
        ['Email', input.billToEmail],
        ['Invoice date', input.invoiceDate || 'Today'],
        ['Due date', input.dueDate],
        ...input.lineItems.map((l, i) => [`Item ${i + 1}`, `${l.description} (${l.quantity} x ${l.rate})`]),
        ['Tax rate', input.taxRate != null ? `${input.taxRate}%` : null],
        ['Discount', input.discount ? money(input.discount) : null],
        ['Total', money(totals.total)],
        ['Linked lead', refs.lead?.companyName],
        ['Linked client', refs.client?.companyName || refs.client?.name],
        ['Notes', input.notes],
        ['Status', 'Draft. Not sent to the customer'],
      ]
        .filter(([, v]) => v)
        .map(([label, value]) => ({ label, value })),
      warnings: [],
    };
  },

  async execute(input, { orgId, userId }) {
    const refs = await resolveRefs(strapi, input, orgId);
    const { leadCompanyId, clientAccountId, ...rest } = input;
    const org = await strapi.entityService.findOne(ORG_UID, orgId, { fields: ['name'] });
    const data = {
      ...rest,
      currency: input.currency || 'INR',
      invoiceDate: input.invoiceDate || new Date().toISOString().slice(0, 10),
      documentType: 'INVOICE',
      fromOrgName: org?.name || null,
      status: 'DRAFT',
      amountPaid: 0,
      organization: orgId,
      assignedTo: userId,
      invoiceNumber: await reserveInvoiceNumber(strapi, orgId),
    };
    if (refs.lead) data.leadCompany = refs.lead.id;
    if (refs.client) data.clientAccount = refs.client.id;
    Object.assign(data, applyTotals(data));
    data.status = 'DRAFT'; // applyTotals keeps DRAFT; stated again so no future change can send it
    const inv = await strapi.entityService.create(INVOICE_UID, { data });
    const fresh = await strapi.entityService.findOne(INVOICE_UID, inv.id);
    return {
      result: { id: inv.id, invoiceNumber: inv.invoiceNumber, total: inv.total, currency: inv.currency, app: 'invoice', url: `/invoices/${inv.id}` },
      undoData: { invoiceId: inv.id, updatedAt: fresh.updatedAt },
      subject: { type: 'invoice', id: inv.id },
      summary: `Created draft invoice ${inv.invoiceNumber} for ${input.billToName}`,
    };
  },

  async undo({ invoiceId, updatedAt }, { orgId, record }) {
    if (Date.now() - new Date(record.executedAt).getTime() > undoWindowMs()) throw new AiError('The undo window for this invoice has passed.', { code: 'AI_UNDO_EXPIRED', status: 409 });
    const inv = await orgRecord(strapi, INVOICE_UID, invoiceId, orgId);
    if (!inv) return;
    if (inv.status !== 'DRAFT' || Number(inv.amountPaid || 0) > 0 || !sameInstant(inv.updatedAt, updatedAt)) {
      throw new AiError('This invoice was changed after it was created, so it was not removed.', { code: 'AI_UNDO_CHANGED', status: 409 });
    }
    await strapi.entityService.delete(INVOICE_UID, invoiceId);
  },
});

async function resolveRefs(strapi, input, orgId) {
  const refs = {};
  if (input.leadCompanyId) {
    refs.lead = await orgRecord(strapi, LEAD_UID, input.leadCompanyId, orgId);
    if (!refs.lead) throw invalid('That lead was not found in your organization.', { field: 'leadCompanyId' });
  }
  if (input.clientAccountId) {
    refs.client = await orgRecord(strapi, CLIENT_UID, input.clientAccountId, orgId);
    if (!refs.client) throw invalid('That client was not found in your organization.', { field: 'clientAccountId' });
  }
  return refs;
}
