'use strict';

/** Employee records, the directory, onboarding and exits, and what each person is doing in Work and Grow. */

const { C, clean, find, one, create, update, remove, uid, fail, bad, forbidden, personName, mini, getSettings, notify, relId, USER_FIELDS } = require('./core');
const { relationTo, reportsOf } = require('./access');
const S = require('./secure');
const T = require('./time');
const { isSaas } = require('../platform');

const MEMBER = 'api::organization-user.organization-user';
const POP = { department: { fields: ['id', 'name'] }, manager: { fields: ['id', 'code', 'firstName', 'lastName', 'designation'] }, shift: true, user: { fields: ['id', 'email'] } };

const SPEC = {
  code: C.str(30), firstName: C.str(80), lastName: C.str(80), workEmail: C.email(), phone: C.str(30), designation: C.str(120), location: C.str(80),
  employmentType: C.one('full_time', 'part_time', 'contract', 'intern'), joinedOn: C.day(), confirmedOn: C.day(),
  dateOfBirth: C.day(), gender: (v, f) => (v ? C.one('female', 'male', 'other')(v, f) : null), personalEmail: C.email(), address: C.str(500), emergencyContact: C.str(200), skills: C.tags(),
  openingLeave: C.numMap(), taxRegime: C.one('new', 'old'), declaredDeductions: C.num(0, 1e7),
  // Salary and tax of one financial year (its first month) that were paid outside Fudge People: the old payroll or a previous employer.
  priorFy: (v, f) => (v ? C.month()(v, f) : null), priorGross: C.num(0, 1e9), priorTds: C.num(0, 1e9), pfEnabled: C.bool(),
  department: C.ref('api::department.department'), manager: C.ref(uid('employee')), shift: C.ref(uid('shift')),
};
/** What a person may change on their own record. */
const SELF_FIELDS = ['phone', 'personalEmail', 'address', 'emergencyContact', 'skills'];
const PRIVATE = ['dateOfBirth', 'gender', 'personalEmail', 'address', 'emergencyContact', 'openingLeave', 'taxRegime', 'declaredDeductions', 'priorFy', 'priorGross', 'priorTds', 'pfEnabled', 'exitReason'];

const ONBOARDING = [['offer', 'Send the offer letter'], ['documents', 'Collect ID, address and education documents'], ['bank', 'Add bank and PAN details'], ['salary', 'Set the salary'], ['login', 'Create the Fudge OS login'], ['asset', 'Hand over laptop and access card'], ['policies', 'Share the handbook to acknowledge'], ['intro', 'Introduce the manager and team']];
const EXIT = [['handover', 'Finish the work handover'], ['assets', 'Collect company assets'], ['access', 'Transfer open work and revoke access'], ['leave', 'Settle unused leave'], ['final_pay', 'Run the final pay'], ['letters', 'Issue relieving and experience letters']];
const items = (list) => list.map(([key, label]) => ({ key, label, done: false }));

function shape(e, rel) {
  const out = {
    id: e.id, code: e.code, name: personName(e), firstName: e.firstName, lastName: e.lastName, workEmail: e.workEmail, phone: e.phone, designation: e.designation, location: e.location,
    employmentType: e.employmentType, status: e.status, joinedOn: e.joinedOn, skills: e.skills || [], department: e.department ? { id: e.department.id, name: e.department.name } : null, manager: mini(e.manager), hasLogin: Boolean(relId(e.user)),
  };
  if (rel) Object.assign(out, { confirmedOn: e.confirmedOn, exitOn: e.exitOn, shift: e.shift ? { id: e.shift.id, name: e.shift.name, startTime: e.shift.startTime, endTime: e.shift.endTime } : null, userId: relId(e.user) });
  if (rel === 'hr' || rel === 'self') {
    for (const k of PRIVATE) out[k] = e[k] ?? null;
    out.ids = e.secureHints || {};
  }
  return out;
}

async function list(v, q = {}) {
  const filters = {};
  if (q.status && q.status !== 'all') filters.status = q.status;
  else if (!v.isHr || q.status !== 'all') filters.status = { $ne: 'exited' };
  const term = String(q.search || '').trim();
  if (term) filters.$or = ['firstName', 'lastName', 'code', 'designation', 'workEmail'].map((f) => ({ [f]: { $containsi: term } }));
  const rows = await find('employee', v.orgId, filters, { populate: POP, sort: [{ firstName: 'asc' }, { id: 'asc' }] });
  return rows.map((e) => shape(e, relationTo(v, e.id)));
}

async function get(v, id) {
  const e = await one('employee', v.orgId, id, POP, 'Employee');
  const rel = relationTo(v, e.id);
  const rows = await find('employee', v.orgId, { status: { $ne: 'exited' } }, { fields: ['id', 'code', 'firstName', 'lastName', 'designation'], populate: { manager: { fields: ['id'] } } });
  return { ...shape(e, rel), relation: rel, isMe: e.id === v.employeeId, reports: rows.filter((r) => relId(r.manager) === e.id).map(mini) };
}

/** Employee records the plan covers: 10 on Free, the number paid for on Pro and Business. null = no limit. */
async function employeeLimit(orgId) {
  if (!isSaas()) return null;
  const access = (await require('../saas-access').getOrgAccess(strapi, orgId, { fresh: true })).people;
  return access?.limits?.employees ?? null;
}
const headcount = (orgId) => strapi.db.query(uid('employee')).count({ where: { organization: orgId, status: { $ne: 'exited' } } });
async function requireRoom(orgId, adding) {
  const limit = await employeeLimit(orgId);
  if (limit == null) return;
  const count = await headcount(orgId);
  if (count + adding > limit) {
    const { accountsBillingUrl } = require('../saas-plans');
    throw fail(402, `Your Fudge People plan covers ${limit} employees and you have ${count}. Add employees to the plan to continue.`, 'PLAN_EMPLOYEE_LIMIT', { app: 'people', limit, count, upgradeUrl: accountsBillingUrl('people') });
  }
}

async function nextCode(orgId) {
  const rows = await find('employee', orgId, {}, { fields: ['code'] });
  const max = rows.reduce((m, r) => Math.max(m, Number(/^EMP-(\d+)$/.exec(r.code || '')?.[1]) || 0), 0);
  return `EMP-${String(max + 1).padStart(3, '0')}`;
}
async function assertUnique(orgId, data, selfId) {
  for (const f of ['code', 'workEmail']) {
    if (!data[f]) continue;
    const hit = await find('employee', orgId, { [f]: data[f], ...(selfId ? { id: { $ne: selfId } } : {}), ...(f === 'workEmail' ? { status: { $ne: 'exited' } } : {}) }, { limit: 1 });
    if (hit.length) throw bad(`${personName(hit[0])} already uses this ${f === 'code' ? 'employee code' : 'work e-mail'}`, f);
  }
}
async function assertManager(orgId, id, managerId) {
  if (!managerId || !id) return;
  if (managerId === id) throw bad('A person cannot report to themselves', 'manager');
  const rows = await find('employee', orgId, {}, { fields: ['id'], populate: { manager: { fields: ['id'] } } });
  if (reportsOf(rows, id).has(managerId)) throw bad('That would make a loop in the reporting line', 'manager');
}

/** Merges new ID and bank details into the encrypted blob. An empty string removes a value. */
function secureUpdate(existing, input) {
  if (!input || !Object.keys(input).length) return {};
  if (!S.isConfigured()) throw fail(503, 'ID and bank details cannot be saved yet: encryption is not set up on the server (PEOPLE_DATA_KEY).', 'ENCRYPTION_NOT_CONFIGURED');
  const now = S.decrypt(existing);
  for (const [k, raw] of Object.entries(input)) {
    if (!S.FIELDS[k]) continue;
    const val = S.clean(k, raw);
    if (val.startsWith('••••')) continue; // the mask came back unchanged
    if (!val) { delete now[k]; continue; }
    if (!S.FIELDS[k].test.test(val)) throw bad(`${S.FIELDS[k].label} does not look right`, k);
    now[k] = val;
  }
  return { secure: S.encrypt(now), secureHints: S.mask(now) };
}

/** Linked login for a work e-mail, when that person is already in the organization. */
async function memberUserId(orgId, email) {
  if (!email) return null;
  const [m] = await strapi.entityService.findMany(MEMBER, { filters: { organization: orgId, isActive: true, user: { email: { $eqi: email } } }, populate: { user: { fields: ['id'] } }, limit: 1 });
  const userId = m?.user?.id;
  if (!userId) return null;
  return (await strapi.db.query(uid('employee')).count({ where: { organization: orgId, user: userId } })) ? null : userId;
}

async function save(v, id, input) {
  const cur = id ? await one('employee', v.orgId, id, { user: { fields: ['id'] } }, 'Employee') : null;
  const rel = cur ? relationTo(v, cur.id) : null;
  if (!v.isHr && rel !== 'self') throw forbidden();
  const spec = v.isHr ? SPEC : Object.fromEntries(SELF_FIELDS.map((f) => [f, SPEC[f]]));
  const data = await clean(v.orgId, spec, input, { required: cur ? Object.keys(input).filter((f) => f === 'firstName') : ['firstName'] });
  if (v.isHr) Object.assign(data, secureUpdate(cur?.secure, input.ids));
  await assertUnique(v.orgId, data, cur?.id);
  if (cur) {
    await assertManager(v.orgId, cur.id, data.manager);
    await update('employee', cur.id, data);
    return get(v, cur.id);
  }
  await requireRoom(v.orgId, 1);
  if (!data.code) data.code = await nextCode(v.orgId);
  if (!data.joinedOn) data.joinedOn = T.localDay();
  data.user = await memberUserId(v.orgId, data.workEmail);
  data.status = input.startOnboarding ? 'onboarding' : 'active';
  const e = await create('employee', v.orgId, data);
  if (input.startOnboarding) await create('checklist', v.orgId, { type: 'onboarding', status: 'open', dueOn: T.addDays(data.joinedOn, 7), items: items(ONBOARDING), employee: e.id });
  return get(v, e.id);
}

/** Full ID and bank numbers. Every look is written to the organization's activity log. */
async function reveal(v, id) {
  const e = await one('employee', v.orgId, id, {}, 'Employee');
  if (!v.isHr && e.id !== v.employeeId) throw forbidden();
  const { logAccountsActivity } = require('../crm-activity-log');
  await logAccountsActivity(strapi, { organizationId: v.orgId, actorUserId: v.userId, action: 'update', subjectType: 'employee', subjectId: e.id, summary: `Viewed ID and bank details of ${personName(e)}`, meta: { module: 'people' } });
  return S.decrypt(e.secure);
}

/** Workspace members who have no employee record yet. */
async function teamToImport(orgId) {
  const [members, emps] = await Promise.all([
    strapi.entityService.findMany(MEMBER, { filters: { organization: orgId, isActive: true }, populate: { user: USER_FIELDS, primaryDepartment: { fields: ['id', 'name'] } }, limit: 5000 }),
    find('employee', orgId, {}, { fields: ['workEmail'], populate: { user: { fields: ['id'] } } }),
  ]);
  const users = new Set(emps.map((e) => relId(e.user)).filter(Boolean));
  const mails = new Set(emps.map((e) => String(e.workEmail || '').toLowerCase()).filter(Boolean));
  return members.filter((m) => m.user?.id && !users.has(m.user.id) && !mails.has(String(m.user.email || '').toLowerCase()))
    .map((m) => ({ userId: m.user.id, name: personName(m.user), email: m.user.email, jobRole: m.jobRole || null, department: m.primaryDepartment || null, joinedAt: m.joinedAt, firstName: m.user.firstName, lastName: m.user.lastName }));
}
async function importTeam(v, userIds) {
  const wanted = new Set((Array.isArray(userIds) ? userIds : []).map(Number));
  const rows = (await teamToImport(v.orgId)).filter((m) => wanted.has(m.userId));
  if (!rows.length) throw bad('Choose at least one person to add', 'userIds');
  await requireRoom(v.orgId, rows.length);
  for (const m of rows) {
    await create('employee', v.orgId, { code: await nextCode(v.orgId), firstName: m.firstName || m.name, lastName: m.lastName || null, workEmail: m.email, designation: m.jobRole, department: m.department?.id || null, joinedOn: T.localDay(m.joinedAt || new Date()), status: 'active', user: m.userId });
  }
  return { added: rows.length };
}

/** Creates the Fudge OS login: an invitation from the shared invitation service. */
async function invite(v, id) {
  const e = await one('employee', v.orgId, id, { user: { fields: ['id'] } }, 'Employee');
  if (relId(e.user)) throw fail(409, 'This person already has a login', 'HAS_LOGIN');
  if (e.status === 'exited') throw bad('This person has left');
  if (!e.workEmail) throw bad('Add a work e-mail first', 'workEmail');
  const { seatLimitProblem } = require('../saas-org');
  const over = isSaas() ? await seatLimitProblem(strapi, v.orgId, 1) : null;
  if (over) throw fail(400, over.message, 'PLAN_USER_LIMIT', { app: over.apps[0], limit: over.limit });
  for (const old of await strapi.entityService.findMany('api::invitation.invitation', { filters: { email: e.workEmail, organization: v.orgId, status: 'pending' } })) await strapi.entityService.update('api::invitation.invitation', old.id, { data: { status: 'expired' } });
  await strapi.service('api::invitation.invitation').createInvitations(v.orgId, [e.workEmail], v.userId, 'Member', {});
  return { invited: e.workEmail };
}

async function startExit(v, id, input) {
  const e = await one('employee', v.orgId, id, { user: { fields: ['id'] } }, 'Employee');
  if (e.status === 'exited') throw bad('This person has already left');
  await assertNotOwner(v.orgId, e);
  const exitOn = C.day()(input.exitOn, 'exitOn');
  if (!exitOn) throw bad('Choose the last working day', 'exitOn');
  if (e.joinedOn && exitOn < e.joinedOn) throw bad('The last working day is before the joining date', 'exitOn');
  await update('employee', e.id, { status: 'notice', exitOn, exitReason: C.str(200)(input.exitReason, 'exitReason') });
  const [open] = await find('checklist', v.orgId, { employee: e.id, type: 'exit' }, { limit: 1 });
  if (open) await update('checklist', open.id, { dueOn: exitOn });
  else await create('checklist', v.orgId, { type: 'exit', status: 'open', dueOn: exitOn, items: items(EXIT), employee: e.id });
  return get(v, e.id);
}
async function assertNotOwner(orgId, e) {
  const org = await strapi.db.query('api::organization.organization').findOne({ where: { id: orgId }, populate: { owner: true } });
  if (relId(e.user) && relId(e.user) === org?.owner?.id) throw fail(409, 'The organization owner cannot leave. Move ownership in Accounts first.', 'IS_OWNER');
}

/**
 * Last step of an exit: open leads, deals, tasks and projects move to a colleague (the same transfer
 * Accounts uses), the membership is switched off, which closes every Fudge OS app at once.
 */
async function completeExit(v, id, input) {
  const e = await one('employee', v.orgId, id, { user: { fields: ['id'] } }, 'Employee');
  if (e.status !== 'notice') throw bad('Start the exit first');
  if (e.id === v.employeeId) throw forbidden('Someone else has to complete your own exit');
  await assertNotOwner(v.orgId, e);
  const userId = relId(e.user);
  let transferred = null;
  if (userId) {
    const [m] = await strapi.entityService.findMany(MEMBER, { filters: { organization: v.orgId, user: userId, isActive: true }, limit: 1 });
    if (m) {
      const to = await one('employee', v.orgId, input.transferTo, { user: { fields: ['id'] } }, 'The colleague taking over').catch(() => null);
      const toUser = relId(to?.user);
      if (!toUser || toUser === userId) throw bad('Choose a colleague with a login to take over the open work', 'transferTo');
      const { transferUserAssignments, removeUserFromOrgStructure, assertActiveOrgMember } = require('../user-assignment-transfer');
      await assertActiveOrgMember(strapi, v.orgId, toUser, 'The colleague taking over').catch((err) => { throw bad(err.message, 'transferTo'); });
      transferred = await transferUserAssignments(strapi, { organizationId: v.orgId, fromUserId: userId, toUserId: toUser });
      await removeUserFromOrgStructure(strapi, { organizationId: v.orgId, userId });
      await strapi.entityService.update(MEMBER, m.id, { data: { isActive: false } });
    }
  }
  // Their reports move up one level so nobody is left without an approver.
  const full = await one('employee', v.orgId, id, { manager: { fields: ['id'] } });
  for (const r of await find('employee', v.orgId, { manager: e.id }, { fields: ['id'] })) await update('employee', r.id, { manager: relId(full.manager) });
  await update('employee', e.id, { status: 'exited' });
  return { transferred, accessRevoked: Boolean(transferred) };
}

async function destroy(v, id) {
  const e = await one('employee', v.orgId, id, {}, 'Employee');
  for (const k of ['payslip', 'attendance', 'leave-request', 'expense']) {
    if (await strapi.db.query(uid(k)).count({ where: { organization: v.orgId, employee: e.id } })) throw fail(409, 'This person has history in People. Start an exit instead of deleting the record.', 'HAS_HISTORY');
  }
  for (const k of ['checklist', 'document', 'letter', 'salary', 'pay-adjustment', 'policy-ack', 'kudos', 'ticket', 'review']) for (const r of await find(k, v.orgId, { employee: e.id }, { fields: ['id'] })) await remove(k, r.id);
  await remove('employee', e.id);
  return { deleted: true };
}

/** What this person is doing in the other apps. A section is null when the org does not have that app. */
async function workSummary(v, id) {
  const e = await one('employee', v.orgId, id, { user: { fields: ['id'] } }, 'Employee');
  if (!relationTo(v, e.id)) throw forbidden();
  const userId = relId(e.user);
  if (!userId) return { hasLogin: false, work: null, grow: null };
  const apps = isSaas() ? await require('../saas-access').getOrgAccess(strapi, v.orgId) : { pm: { access: 'full' }, crm: { access: 'full' } };
  const on = (slug) => apps[slug] && apps[slug].access !== 'locked';
  const org = v.orgId;
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const today = T.localDay();
  const count = (u, where) => strapi.db.query(u).count({ where: { organization: org, ...where } });
  const out = { hasLogin: true, work: null, grow: null };
  if (on('pm')) {
    const TASK = 'api::task.task';
    const open = { assignee: userId, status: { $notIn: ['COMPLETED', 'CANCELLED'] } };
    const [openTasks, overdue, done, entries, goals] = await Promise.all([
      count(TASK, open),
      count(TASK, { ...open, scheduledDate: { $lt: `${today}T00:00:00.000Z` } }),
      count(TASK, { assignee: userId, status: 'COMPLETED', completedAt: { $gte: since } }),
      strapi.entityService.findMany('api::timesheet.time-entry', { filters: { organization: org, user: userId, date: { $gte: since.slice(0, 10) } }, fields: ['hours', 'billable'], populate: { project: { fields: ['id', 'name'] } }, limit: 5000 }),
      strapi.entityService.findMany('api::goal.objective', { filters: { organization: org, owner: userId, status: 'active', visibility: 'organization' }, fields: ['id', 'title', 'progress', 'periodLabel'], limit: 20 }),
    ]);
    const projects = {};
    for (const t of entries) if (t.project) { const p = (projects[t.project.id] ||= { id: t.project.id, name: t.project.name, hours: 0 }); p.hours += Number(t.hours) || 0; }
    const hours = entries.reduce((s, t) => s + (Number(t.hours) || 0), 0);
    out.work = { openTasks, overdue, completed30: done, hours30: Math.round(hours * 10) / 10, billable30: Math.round(entries.filter((t) => t.billable !== false).reduce((s, t) => s + (Number(t.hours) || 0), 0) * 10) / 10, projects: Object.values(projects).sort((a, b) => b.hours - a.hours).slice(0, 5), goals };
  }
  if (on('crm')) {
    const DEAL = 'api::deal.deal';
    const stages = (await strapi.entityService.findMany(DEAL, { filters: { organization: org, assignedTo: userId }, fields: ['stage', 'value', 'closedAt', 'updatedAt'], limit: 5000 })).map((d) => ({ s: String(d.stage || '').toLowerCase(), v: Number(d.value) || 0, at: new Date(d.closedAt || d.updatedAt).toISOString() }));
    const openDeals = stages.filter((d) => d.s !== 'won' && d.s !== 'lost');
    const won = stages.filter((d) => d.s === 'won' && d.at >= since);
    const sum = (a) => a.reduce((n, d) => n + d.v, 0);
    out.grow = { openLeads: await count('api::lead-company.lead-company', { assignedTo: userId, status: { $notIn: ['LOST', 'CONVERTED'] } }), openDeals: openDeals.length, pipeline: sum(openDeals), won30: won.length, wonValue30: sum(won) };
  }
  return out;
}

module.exports = { ONBOARDING, EXIT, POP, shape, list, get, save, reveal, teamToImport, importTeam, invite, startExit, completeExit, destroy, workSummary, headcount, employeeLimit, getSettings, notify };
