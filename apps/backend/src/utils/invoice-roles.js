'use strict';

/**
 * Fudge Invoice roles, derived from the existing organization role (no parallel role system):
 *   owner   = the organization's owner (an Admin who created the org)
 *   admin   = org role Admin
 *   manager = org role Manager
 *   member  = every other member (org role Member and custom roles)
 */

const INVOICE_ROLES = ['owner', 'admin', 'manager', 'member'];

const RANK = { member: 0, manager: 1, admin: 2, owner: 3 };

/** Lowest Invoice role that may use each area. */
const AREA_MIN_ROLE = {
  invoices: 'member',
  customers: 'member',
  items: 'member',
  payments: 'manager',
  reports: 'manager',
  settings: 'admin',
  billing: 'owner',
};

function invoiceRoleFor(orgRole, { isOwner = false } = {}) {
  const code = String(orgRole?.code || '').trim().toLowerCase();
  const name = String(orgRole?.name || '').trim().toLowerCase();
  const isAdmin = code === 'admin' || code.endsWith('-admin') || name === 'admin';
  if (isAdmin) return isOwner ? 'owner' : 'admin';
  if (isOwner) return 'owner';
  if (code === 'manager' || name === 'manager') return 'manager';
  return 'member';
}

function invoiceCan(role, area) {
  const min = AREA_MIN_ROLE[area];
  if (!min || RANK[role] === undefined) return false;
  return RANK[role] >= RANK[min];
}

module.exports = { INVOICE_ROLES, AREA_MIN_ROLE, invoiceRoleFor, invoiceCan };
