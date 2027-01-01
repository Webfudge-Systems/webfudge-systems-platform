'use strict';

const { canAccess } = require('./rbac');

function deny(ctx, message) {
  ctx.forbidden(message);
  return ctx.body ?? { data: null, error: { status: 403, name: 'ForbiddenError', message } };
}
const { invoiceRoleFor, invoiceCan } = require('./invoice-roles');

const CRM_LEVEL = { read: 'read', write: 'write', manage: 'manage' };

/** The caller's Fudge Invoice role, derived from their organization role. */
function invoiceRoleOf(ctx) {
  const role = ctx?.state?.orgRoleDetails || { name: ctx?.state?.orgRole, code: ctx?.state?.orgRoleCode };
  return invoiceRoleFor(role);
}

// What Grow people with client-invoice access may also use, so billing works the same from both apps.
const GROW_AREAS = new Set(['invoices', 'customers', 'items', 'payments']);

/**
 * Gate an Invoice area. Returns null when allowed, else a 403 body.
 * These areas also stay reachable by anyone with Grow's client_invoices access, so both apps share the data.
 */
function requireInvoiceArea(ctx, area, level = 'read') {
  if (invoiceCan(invoiceRoleOf(ctx), area)) return null;
  if (GROW_AREAS.has(area) && canAccess(ctx, 'crm', 'client_invoices', CRM_LEVEL[level] || 'read')) return null;
  return deny(ctx, `You do not have access to Invoice ${area}`);
}

module.exports = { invoiceRoleOf, requireInvoiceArea };
