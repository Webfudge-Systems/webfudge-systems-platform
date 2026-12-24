'use strict';

/**
 * Fudge Ads roles, derived from the existing organization role (no parallel role system):
 *   owner   = the organization's owner
 *   admin   = org role Admin
 *   manager = org role Manager (builds and edits campaigns, creatives, audiences)
 *   viewer  = every other member (sees campaigns and reports, changes nothing)
 * Mirror of apps/ads/lib/roles.js, keep the two in step.
 */

const ADS_ROLES = ['owner', 'admin', 'manager', 'viewer'];
const RANK = { viewer: 0, manager: 1, admin: 2, owner: 3 };

/** Lowest Ads role that may use each area. */
const AREA_MIN_ROLE = {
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
};

function adsRoleFor(orgRole, { isOwner = false } = {}) {
  const code = String(orgRole?.code || '').trim().toLowerCase();
  const name = String(orgRole?.name || '').trim().toLowerCase();
  const isAdmin = code === 'admin' || code.endsWith('-admin') || name === 'admin';
  if (isAdmin) return isOwner ? 'owner' : 'admin';
  if (isOwner) return 'owner';
  if (code === 'manager' || name === 'manager') return 'manager';
  return 'viewer';
}

function adsCan(role, area) {
  const min = AREA_MIN_ROLE[area];
  if (!min || RANK[role] === undefined) return false;
  return RANK[role] >= RANK[min];
}

/** Ads role of the signed-in user (needs jwt-auth to have run). */
async function resolveRole(ctx) {
  const org = await strapi.db.query('api::organization.organization').findOne({ where: { id: ctx.state.orgId }, populate: { owner: true } });
  const isOwner = org?.owner?.id != null && Number(org.owner.id) === Number(ctx.state.user.id);
  return adsRoleFor(ctx.state.orgRoleDetails || { name: ctx.state.orgRole, code: ctx.state.orgRoleCode }, { isOwner });
}

module.exports = { ADS_ROLES, AREA_MIN_ROLE, adsRoleFor, adsCan, resolveRole };
