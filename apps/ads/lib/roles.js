/**
 * Fudge Ads roles (Owner / Admin / Manager / Viewer), derived from the organization role.
 * Mirror of apps/backend/src/utils/ads/roles.js, keep the two in step.
 */
export const ADS_ROLES = ['owner', 'admin', 'manager', 'viewer']

const RANK = { viewer: 0, manager: 1, admin: 2, owner: 3 }

export const AREA_MIN_ROLE = {
  overview: 'viewer',
  campaigns: 'viewer',
  creatives: 'viewer',
  audiences: 'viewer',
  reports: 'viewer',
  leads: 'viewer',
  'campaigns.edit': 'manager',
  'creatives.edit': 'manager',
  'audiences.edit': 'manager',
  'leads.push': 'manager',
  accounts: 'admin',
  settings: 'admin',
  team: 'admin',
  billing: 'owner',
}

export const ROLE_LABEL = { owner: 'Owner', admin: 'Admin', manager: 'Manager', viewer: 'Viewer' }

export const ROLE_HELP = {
  owner: 'Everything, including billing and the plan.',
  admin: 'Connect ad accounts, manage settings and the team.',
  manager: 'Build and edit campaigns, creatives and audiences, and send leads to Grow.',
  viewer: 'See campaigns, reports and leads. Cannot change anything.',
}

export function adsRoleFor(orgRole, { isOwner = false } = {}) {
  const code = String(orgRole?.code || '').trim().toLowerCase()
  const name = String(orgRole?.name || '').trim().toLowerCase()
  const isAdmin = code === 'admin' || code.endsWith('-admin') || name === 'admin'
  if (isAdmin) return isOwner ? 'owner' : 'admin'
  if (isOwner) return 'owner'
  if (code === 'manager' || name === 'manager') return 'manager'
  return 'viewer'
}

export function adsCan(role, area) {
  const min = AREA_MIN_ROLE[area]
  if (!min || RANK[role] === undefined) return false
  return RANK[role] >= RANK[min]
}
