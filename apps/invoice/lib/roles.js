/**
 * Invoice roles (Owner / Admin / Manager / Member), derived from the organization role.
 * Mirror of apps/backend/src/utils/invoice-roles.js, keep the two in step.
 */
export const INVOICE_ROLES = ['owner', 'admin', 'manager', 'member']

const RANK = { member: 0, manager: 1, admin: 2, owner: 3 }

export const AREA_MIN_ROLE = {
  invoices: 'member',
  customers: 'member',
  items: 'member',
  payments: 'manager',
  reports: 'manager',
  settings: 'admin',
  billing: 'owner',
}

export const ROLE_LABEL = { owner: 'Owner', admin: 'Admin', manager: 'Manager', member: 'Member' }

export function invoiceRoleFor(orgRole, { isOwner = false } = {}) {
  const code = String(orgRole?.code || '').trim().toLowerCase()
  const name = String(orgRole?.name || '').trim().toLowerCase()
  const isAdmin = code === 'admin' || code.endsWith('-admin') || name === 'admin'
  if (isAdmin) return isOwner ? 'owner' : 'admin'
  if (isOwner) return 'owner'
  if (code === 'manager' || name === 'manager') return 'manager'
  return 'member'
}

export function invoiceCan(role, area) {
  const min = AREA_MIN_ROLE[area]
  if (!min || RANK[role] === undefined) return false
  return RANK[role] >= RANK[min]
}
