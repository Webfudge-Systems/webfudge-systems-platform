/**
 * Connect roles (Owner / Admin / Manager / Agent), derived from the organization role.
 * Mirror of apps/backend/src/utils/connect-roles.js, keep the two in step.
 */
export const CONNECT_ROLES = ['owner', 'admin', 'manager', 'agent']

const RANK = { agent: 0, manager: 1, admin: 2, owner: 3 }

export const AREA_MIN_ROLE = {
  inbox: 'agent',
  contacts: 'agent',
  templates: 'manager',
  campaigns: 'manager',
  settings: 'admin',
  billing: 'owner',
  analytics: 'manager',
}

export const ROLE_LABEL = { owner: 'Owner', admin: 'Admin', manager: 'Manager', agent: 'Agent' }

export function connectRoleFor(orgRole, { isOwner = false } = {}) {
  const code = String(orgRole?.code || '').trim().toLowerCase()
  const name = String(orgRole?.name || '').trim().toLowerCase()
  const isAdmin = code === 'admin' || code.endsWith('-admin') || name === 'admin'
  if (isAdmin) return isOwner ? 'owner' : 'admin'
  if (isOwner) return 'owner'
  if (code === 'manager' || name === 'manager') return 'manager'
  return 'agent'
}

export function connectCan(role, area) {
  const min = AREA_MIN_ROLE[area]
  if (!min || RANK[role] === undefined) return false
  return RANK[role] >= RANK[min]
}
