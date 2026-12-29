'use strict';

/**
 * Who may do what in Fudge People. Derived from the organization role plus the reporting line,
 * so there is no second role system:
 *   owner / admin = the organization's owner or an Admin
 *   hr            = an organization role called HR, People or Human resources
 *   lead          = has people reporting to them (directly or further down)
 *   employee      = everyone else
 * Admin, owner and HR see everyone, salaries included. A lead sees and approves for their own
 * reports, never their pay. An employee sees themselves and the directory.
 * The apps never re-derive this: GET /people/me returns `areas`.
 */

const EMP = 'api::people.people-employee';
const relId = (v) => (v == null ? null : typeof v === 'object' ? v.id ?? null : Number(v));

const AREAS = {
  employee: ['self', 'directory'],
  lead: ['self', 'directory', 'team', 'approvals'],
  hr: ['self', 'directory', 'team', 'approvals', 'hr', 'payroll', 'settings'],
  admin: ['self', 'directory', 'team', 'approvals', 'hr', 'payroll', 'settings', 'access'],
  owner: ['self', 'directory', 'team', 'approvals', 'hr', 'payroll', 'settings', 'access', 'billing'],
};

function peopleRoleFor(orgRole, { isOwner = false, hasReports = false } = {}) {
  const code = String(orgRole?.code || '').trim().toLowerCase();
  const name = String(orgRole?.name || '').trim().toLowerCase();
  if (isOwner) return 'owner';
  if (code === 'admin' || code.endsWith('-admin') || name === 'admin') return 'admin';
  if (/^(hr|people|human[ _-]?resources?)\b/.test(name) || /^(hr|people|human[_-]?resources?)([_-]|$)/.test(code)) return 'hr';
  return hasReports ? 'lead' : 'employee';
}

/** Everyone below `id` in the reporting line. Safe against loops. */
function reportsOf(rows, id) {
  const kids = new Map();
  for (const e of rows) { const m = relId(e.manager); if (m) kids.set(m, [...(kids.get(m) || []), e.id]); }
  const out = new Set();
  const walk = (x) => { for (const k of kids.get(x) || []) if (k !== id && !out.has(k)) { out.add(k); walk(k); } };
  if (id) walk(id);
  return out;
}

/** The signed-in person: role, areas, own employee record, and the ids of the people they lead. */
async function resolveViewer(strapi, ctx) {
  const orgId = ctx.state.orgId;
  const user = ctx.state.user;
  const rows = await strapi.entityService.findMany(EMP, { filters: { organization: orgId }, fields: ['id', 'workEmail', 'status'], populate: { manager: { fields: ['id'] }, user: { fields: ['id'] } }, limit: 10000 });
  let mine = rows.find((e) => relId(e.user) === user.id);
  if (!mine && user.email) {
    // First visit of someone HR added by e-mail: link the login to the record once.
    mine = rows.find((e) => !relId(e.user) && e.status !== 'exited' && String(e.workEmail || '').toLowerCase() === String(user.email).toLowerCase());
    if (mine) await strapi.entityService.update(EMP, mine.id, { data: { user: user.id } });
  }
  const team = reportsOf(rows, mine?.id);
  const org = await strapi.db.query('api::organization.organization').findOne({ where: { id: orgId }, populate: { owner: true } });
  const isOwner = org?.owner?.id != null && Number(org.owner.id) === Number(user.id);
  const role = peopleRoleFor(ctx.state.orgRoleDetails || { name: ctx.state.orgRole, code: ctx.state.orgRoleCode }, { isOwner, hasReports: team.size > 0 });
  const areas = AREAS[role];
  return { orgId, userId: user.id, role, areas, can: (a) => areas.includes(a), isHr: areas.includes('hr'), employeeId: mine?.id || null, team, orgName: org?.name };
}

/** 'hr' | 'team' | 'self' | null: how this viewer relates to an employee. */
function relationTo(viewer, employeeId) {
  if (viewer.isHr) return 'hr';
  if (viewer.employeeId && Number(employeeId) === viewer.employeeId) return 'self';
  if (viewer.team.has(Number(employeeId))) return 'team';
  return null;
}

module.exports = { AREAS, peopleRoleFor, reportsOf, resolveViewer, relationTo, relId };
