'use strict';

/** Home numbers, first-time setup and team signals. */

const { find, create, uid, EMP_MINI, mini, personName, getSettings, relId } = require('./core');
const E = require('./employees');
const A = require('./attendance');
const R = require('./records');
const T = require('./time');
const { isSaas } = require('../platform');

const DEFAULT_LEAVE = [
  { name: 'Casual leave', code: 'CL', annualDays: 12, accrual: 'monthly', paid: true, carryForwardMax: 0, active: true },
  { name: 'Sick leave', code: 'SL', annualDays: 6, accrual: 'yearly', paid: true, carryForwardMax: 0, active: true },
  { name: 'Earned leave', code: 'EL', annualDays: 15, accrual: 'monthly', paid: true, carryForwardMax: 30, active: true },
  { name: 'Unpaid leave', code: 'LOP', annualDays: 0, accrual: 'yearly', paid: false, carryForwardMax: 0, active: true },
];
const seeding = new Map();
/** Leave types and a day shift for a new organization, once. */
async function ensureDefaults(orgId) {
  if (await strapi.db.query(uid('setting')).count({ where: { organization: orgId } })) return;
  if (!seeding.has(orgId)) {
    seeding.set(orgId, (async () => {
      await create('setting', orgId, { data: {} });
      for (const t of DEFAULT_LEAVE) await create('leave-type', orgId, t);
      await create('shift', orgId, { name: 'Day shift', startTime: '09:30', endTime: '18:30', graceMinutes: 15, weeklyOffs: [0] });
    })().finally(() => seeding.delete(orgId)));
  }
  await seeding.get(orgId);
}

async function me(v) {
  await ensureDefaults(v.orgId);
  const access = isSaas() ? (await require('../saas-access').getOrgAccess(strapi, v.orgId)) : {};
  const on = (s) => !isSaas() || Boolean(access[s] && access[s].access !== 'locked');
  return { role: v.role, areas: v.areas, timeZone: T.TIME_ZONE, employeeId: v.employeeId, hasReports: v.team.size > 0, organization: { id: v.orgId, name: v.orgName }, apps: { pm: on('pm'), crm: on('crm') } };
}

/** Next time a yearly date comes round, within `days`. */
function upcoming(date, today, days) {
  if (!date) return null;
  for (const y of [Number(today.slice(0, 4)), Number(today.slice(0, 4)) + 1]) {
    const next = `${y}-${date.slice(5) === '02-29' && !T.isDay(`${y}-02-29`) ? '02-28' : date.slice(5)}`;
    if (next >= today) return next <= T.addDays(today, days) ? next : null;
  }
  return null;
}

async function overview(v) {
  const today = T.localDay();
  const [people, awayNow, awaySoon, approvals, holidays, policies, attendance] = await Promise.all([
    find('employee', v.orgId, { status: { $ne: 'exited' } }, { fields: ['id', 'code', 'firstName', 'lastName', 'designation', 'dateOfBirth', 'joinedOn', 'status', 'location'], populate: { department: { fields: ['id', 'name'] } } }),
    A.away(v.orgId, today, today), A.away(v.orgId, T.addDays(today, 1), T.addDays(today, 14)),
    R.approvals(v), A.holidaysOf(v.orgId), R.list('policy', v, { status: 'published' }),
    find('attendance', v.orgId, { date: today, status: { $in: ['present', 'half_day'] } }, { fields: ['id', 'late'], populate: { employee: { fields: ['id'] } } }),
  ]);
  const dates = [];
  for (const e of people) {
    const b = upcoming(e.dateOfBirth, today, 14);
    if (b) dates.push({ kind: 'birthday', date: b, employee: mini(e) });
    const j = upcoming(e.joinedOn, today, 14);
    if (j && j.slice(0, 4) > e.joinedOn.slice(0, 4)) dates.push({ kind: 'anniversary', date: j, years: Number(j.slice(0, 4)) - Number(e.joinedOn.slice(0, 4)), employee: mini(e) });
  }
  const departments = {};
  for (const e of people) { const d = e.department?.name || 'No department'; departments[d] = (departments[d] || 0) + 1; }
  const out = {
    today,
    headcount: people.length,
    onboarding: people.filter((e) => e.status === 'onboarding').length,
    leaving: people.filter((e) => e.status === 'notice').length,
    presentToday: attendance.length,
    awayToday: awayNow,
    awaySoon: awaySoon.filter((a) => !awayNow.some((x) => x.id === a.id)).slice(0, 8),
    approvals: { count: approvals.length, items: approvals.slice(0, 5) },
    holidays: holidays.filter((h) => h.date >= today).slice(0, 4),
    dates: dates.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8),
    departments: Object.entries(departments).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 8),
    toAcknowledge: v.employeeId ? policies.filter((p) => p.requiresAck && !p.acknowledged).map((p) => ({ id: p.id, title: p.title })) : [],
    attendance: await A.today(v),
    balances: v.employeeId ? await A.balances(v.orgId, v.employeeId) : [],
  };
  if (v.isHr) {
    const [run] = await find('payroll-run', v.orgId, {}, { sort: { month: 'desc' }, limit: 1, fields: ['id', 'month', 'status', 'totals'] });
    out.openTickets = await strapi.db.query(uid('ticket')).count({ where: { organization: v.orgId, status: { $ne: 'resolved' } } });
    out.lastRun = run || null;
    out.toImport = (await E.teamToImport(v.orgId)).length;
  }
  return out;
}

/**
 * Team signals: early signs that someone may be overloaded or drifting. Plain rules over dates,
 * hours and tasks, each with its reason, so a manager can check it. Not a prediction or a score.
 */
async function signals(v) {
  const today = T.localDay();
  const from30 = T.addDays(today, -30);
  const from14 = T.addDays(today, -14);
  const ids = v.isHr ? null : [...v.team];
  if (ids && !ids.length) return [];
  const pop = { employee: { fields: ['id'] } };
  const [settings, people, attendance, leaves] = await Promise.all([
    getSettings(v.orgId),
    find('employee', v.orgId, { status: { $in: ['active', 'onboarding'] }, ...(ids ? { id: { $in: ids } } : {}) }, { populate: { user: { fields: ['id'] }, manager: EMP_MINI } }),
    find('attendance', v.orgId, { date: { $gte: from30 } }, { populate: pop }),
    find('leave-request', v.orgId, { status: 'approved', toDate: { $gte: T.addDays(today, -180) } }, { populate: pop }),
  ]);
  const access = isSaas() ? await require('../saas-access').getOrgAccess(strapi, v.orgId) : { pm: { access: 'full' } };
  const overdue = new Map();
  if (access.pm && access.pm.access !== 'locked') {
    const rows = await strapi.entityService.findMany('api::task.task', { filters: { organization: v.orgId, status: { $notIn: ['COMPLETED', 'CANCELLED'] }, scheduledDate: { $lt: `${today}T00:00:00.000Z` }, assignee: { id: { $notNull: true } } }, fields: ['id'], populate: { assignee: { fields: ['id'] } }, limit: 10000 });
    for (const t of rows) overdue.set(relId(t.assignee), (overdue.get(relId(t.assignee)) || 0) + 1);
  }
  const out = [];
  for (const e of people) {
    const mine = attendance.filter((a) => relId(a.employee) === e.id);
    const reasons = [];
    const add = (key, text, weight) => reasons.push({ key, text, weight });
    if (e.joinedOn && e.joinedOn < T.addDays(today, -180) && String(T.localDay(e.createdAt)) < from30 && !leaves.some((l) => relId(l.employee) === e.id)) add('no_leave', 'No leave taken in the last 6 months', 2);
    const recent = mine.filter((a) => a.date >= from14 && a.workedMinutes > 0);
    if (recent.length >= 5) {
      const avg = recent.reduce((s, a) => s + a.workedMinutes, 0) / recent.length / 60;
      if (avg >= settings.hoursPerDay + 1.5) add('long_hours', `Averaging ${avg.toFixed(1)} hours a day over the last 2 weeks`, 2);
    }
    const late = mine.filter((a) => a.late).length;
    if (late >= 5) add('late', `Late ${late} times in the last 30 days`, 1);
    const od = overdue.get(relId(e.user)) || 0;
    if (od >= 5) add('overdue', `${od} overdue tasks in Fudge Work`, 1);
    if (reasons.length) out.push({ employee: mini(e), manager: mini(e.manager), level: reasons.reduce((s, r) => s + r.weight, 0) >= 3 ? 'high' : 'watch', reasons: reasons.map(({ key, text }) => ({ key, text })) });
  }
  return out.sort((a, b) => (a.level === b.level ? b.reasons.length - a.reasons.length : a.level === 'high' ? -1 : 1));
}

module.exports = { ensureDefaults, me, overview, signals, upcoming, personName };
