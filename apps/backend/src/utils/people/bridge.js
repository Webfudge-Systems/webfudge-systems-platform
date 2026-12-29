'use strict';

/**
 * What the other Fudge OS apps read from Fudge People. Every function answers "nothing" when the
 * organization does not have People, so Grow, Work and the assistant behave exactly as before.
 */

const { isSaas } = require('../platform');
const T = require('./time');
const { find, getSettings, calendarFor, relId } = require('./core');

async function hasPeople(strapi, orgId) {
  if (!isSaas() || !orgId) return false;
  const a = (await require('../saas-access').getOrgAccess(strapi, orgId)).people;
  return Boolean(a && a.access !== 'locked');
}

/** User ids on approved full-day leave on `day`. Grow skips them when it assigns new leads. */
async function usersOnLeave(strapi, orgId, day = T.localDay()) {
  if (!(await hasPeople(strapi, orgId))) return new Set();
  const rows = await find('leave-request', orgId, { status: 'approved', halfDay: { $ne: true }, fromDate: { $lte: day }, toDate: { $gte: day } }, { fields: ['id'], populate: { employee: { fields: ['id'], populate: { user: { fields: ['id'] } } } } });
  return new Set(rows.map((r) => relId(r.employee?.user)).filter(Boolean));
}

/**
 * Days off per user between two dates: Map userId → { perWeek, days: { 'YYYY-MM-DD': { days: 1|0.5, reason: 'leave'|'holiday' } } }.
 * Fudge Work takes these off the weekly capacity. Only working days are listed.
 */
async function daysOff(strapi, orgId, from, to) {
  const out = new Map();
  if (!(await hasPeople(strapi, orgId))) return out;
  const [settings, holidays, people, leaves] = await Promise.all([
    getSettings(orgId), find('holiday', orgId, { date: { $gte: from, $lte: to } }),
    find('employee', orgId, { status: { $ne: 'exited' }, user: { id: { $notNull: true } } }, { populate: { shift: true, user: { fields: ['id'] } } }),
    find('leave-request', orgId, { status: 'approved', fromDate: { $lte: to }, toDate: { $gte: from } }, { populate: { employee: { fields: ['id'] } } }),
  ]);
  for (const e of people) {
    const days = {};
    const cal = calendarFor(settings, holidays, e);
    for (const h of holidays) if (T.holidayApplies(h, e.location) && !cal.weeklyOffs.includes(T.weekday(h.date))) days[h.date] = { days: 1, reason: 'holiday' };
    for (const l of leaves.filter((x) => relId(x.employee) === e.id)) for (const d of T.workingDays({ ...cal, from: l.fromDate > from ? l.fromDate : from, to: l.toDate < to ? l.toDate : to })) days[d] = { days: l.halfDay ? 0.5 : 1, reason: 'leave' };
    if (Object.keys(days).length) out.set(relId(e.user), { perWeek: 7 - cal.weeklyOffs.length || 1, days });
  }
  return out;
}

/** Hourly cost per user from the current salary (annual CTC over 52 weeks of the person's weekly hours in Work). Used where Work has no manual rate. */
async function hourlyCosts(strapi, orgId) {
  const out = new Map();
  if (!(await hasPeople(strapi, orgId))) return out;
  const rows = await find('salary', orgId, { effectiveFrom: { $lte: T.localDay() } }, { sort: { effectiveFrom: 'asc' }, populate: { employee: { fields: ['id'], populate: { user: { fields: ['id'] } } } } });
  if (!rows.length) return out;
  const members = await strapi.entityService.findMany('api::organization-user.organization-user', { filters: { organization: orgId, isActive: true }, fields: ['weeklyCapacityHours'], populate: { user: { fields: ['id'] } }, limit: 5000 });
  const hours = new Map(members.map((m) => [relId(m.user), Number(m.weeklyCapacityHours) || 40]));
  for (const s of rows) { const u = relId(s.employee?.user); if (u) out.set(u, Math.round((Number(s.annualCtc) / (52 * (hours.get(u) || 40))) * 100) / 100); }
  return out;
}

module.exports = { hasPeople, usersOnLeave, daysOff, hourlyCosts };
