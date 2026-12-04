'use strict';

/**
 * Fudge Connect roles, derived from the existing organization role (no parallel role system):
 *   owner   = the organization's owner (an Admin who created the org)
 *   admin   = org role Admin
 *   manager = org role Manager
 *   agent   = every other member (org role Member and custom roles)
 */

const CONNECT_ROLES = ['owner', 'admin', 'manager', 'agent'];

const RANK = { agent: 0, manager: 1, admin: 2, owner: 3 };

/** Lowest Connect role that may use each area. */
const AREA_MIN_ROLE = {
  inbox: 'agent',
  contacts: 'agent',
  templates: 'manager',
  campaigns: 'manager',
  settings: 'admin',
  billing: 'owner',
  analytics: 'manager',
};

function connectRoleFor(orgRole, { isOwner = false } = {}) {
  const code = String(orgRole?.code || '').trim().toLowerCase();
  const name = String(orgRole?.name || '').trim().toLowerCase();
  const isAdmin = code === 'admin' || code.endsWith('-admin') || name === 'admin';
  if (isAdmin) return isOwner ? 'owner' : 'admin';
  if (isOwner) return 'owner';
  if (code === 'manager' || name === 'manager') return 'manager';
  return 'agent';
}

function connectCan(role, area) {
  const min = AREA_MIN_ROLE[area];
  if (!min || RANK[role] === undefined) return false;
  return RANK[role] >= RANK[min];
}

module.exports = { CONNECT_ROLES, AREA_MIN_ROLE, connectRoleFor, connectCan };
