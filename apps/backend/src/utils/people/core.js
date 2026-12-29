'use strict';

/** Shared plumbing for the People services: errors, input cleaning, org-scoped reads, settings, notices. */

const { notifyUsers } = require('../notification-emitter');
const { DEFAULT_RATES, PT_STATES } = require('./pay');
const T = require('./time');
const { relId, relationTo } = require('./access');

const uid = (k) => `api::people.people-${k}`;
const fail = (status, message, code, details) => Object.assign(new Error(message), { status, code, details });
const bad = (message, field) => fail(400, message, 'INVALID', field ? { field } : undefined);
const notFound = (what = 'Record') => fail(404, `${what} not found`);
const forbidden = (m = 'You do not have access to this') => fail(403, m, 'FORBIDDEN');

const USER_FIELDS = { fields: ['id', 'username', 'firstName', 'lastName', 'email'] };
const EMP_MINI = { fields: ['id', 'code', 'firstName', 'lastName', 'designation', 'location', 'status'] };
const personName = (e) => [e?.firstName, e?.lastName].filter(Boolean).join(' ') || e?.username || e?.workEmail || e?.email || 'Unknown';
const mini = (e) => (e ? { id: e.id, code: e.code, name: personName(e), designation: e.designation || null } : null);

/** Input cleaners: each returns a safe value or throws a 400 naming the field. */
const C = {
  str: (max = 200) => (v, f) => { const s = String(v ?? '').trim(); if (s.length > max) throw bad(`${f} is too long`, f); return s || null; },
  num: (min = 0, max = 1e9) => (v, f) => { const n = Number(v); if (v === '' || v == null || !Number.isFinite(n) || n < min || n > max) throw bad(`${f} must be a number between ${min} and ${max}`, f); return n; },
  bool: () => (v) => v === true || v === 'true',
  day: () => (v, f) => { if (v == null || v === '') return null; if (!T.isDay(v)) throw bad(`${f} must be a date`, f); return v; },
  month: () => (v, f) => { if (!T.isMonth(v)) throw bad(`${f} must be a month`, f); return v; },
  time: () => (v, f) => { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''))) throw bad(`${f} must be a time like 09:30`, f); return v; },
  one: (...vals) => (v, f) => { if (!vals.includes(v)) throw bad(`${f} must be one of: ${vals.join(', ')}`, f); return v; },
  email: () => (v, f) => { const s = String(v ?? '').trim().toLowerCase(); if (!s) return null; if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw bad(`${f} is not a valid e-mail address`, f); return s; },
  url: () => (v, f) => { const s = String(v ?? '').trim(); if (!s) return null; if (!/^(https?:\/\/|\/uploads\/)/i.test(s) || s.length > 1000) throw bad(`${f} must be an uploaded file`, f); return s; },
  weekdays: () => (v, f) => { if (!Array.isArray(v) || v.some((x) => !Number.isInteger(x) || x < 0 || x > 6)) throw bad(`${f} must be a list of weekdays`, f); return [...new Set(v)]; },
  tags: () => (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map((x) => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 40),
  numMap: () => (v, f) => { const o = {}; for (const [k, x] of Object.entries(v || {})) { const n = Number(x); if (!Number.isFinite(n) || n < 0 || n > 365) throw bad(`${f} must be numbers`, f); o[String(k).slice(0, 20)] = n; } return o; },
  /** Id of a record of `target` in the same organization (null clears it). */
  ref: (target) => Object.assign((v) => (v == null || v === '' ? null : Number(relId(v))), { target }),
};

/** Applies a { field: cleaner } spec to the input. Only listed fields pass; missing ones are left alone. */
async function clean(orgId, spec, input, { required = [] } = {}) {
  const out = {};
  for (const [f, fn] of Object.entries(spec)) {
    if (input[f] === undefined) continue;
    out[f] = fn(input[f], f);
    if (fn.target && out[f] != null) {
      if (!Number.isInteger(out[f])) throw bad(`${f} was not found`, f);
      const hit = await strapi.db.query(fn.target).count({ where: { id: out[f], organization: orgId } });
      if (!hit) throw bad(`${f} was not found in your organization`, f);
    }
  }
  for (const f of required) if (out[f] == null || out[f] === '') throw bad(`${f} is required`, f);
  return out;
}

const find = (kind, orgId, filters = {}, opts = {}) => strapi.entityService.findMany(uid(kind), { filters: { ...filters, organization: orgId }, limit: 10000, ...opts });
async function one(kind, orgId, id, populate = {}, label) {
  const n = Number(id);
  const row = Number.isInteger(n) && n > 0 ? await strapi.entityService.findOne(uid(kind), n, { populate: { ...populate, organization: { fields: ['id'] } } }) : null;
  if (!row || Number(relId(row.organization)) !== Number(orgId)) throw notFound(label);
  delete row.organization;
  return row;
}
const create = (kind, orgId, data) => strapi.entityService.create(uid(kind), { data: { ...data, organization: orgId } });
const update = (kind, id, data) => strapi.entityService.update(uid(kind), id, { data });
const remove = (kind, id) => strapi.entityService.delete(uid(kind), id);

const DEFAULT_SETTINGS = {
  weeklyOffs: [0],
  hoursPerDay: 8,
  geofence: { enabled: false, lat: null, lng: null, radius: 200 },
  payroll: DEFAULT_RATES,
};
async function getSettings(orgId) {
  const [row] = await find('setting', orgId, {}, { limit: 1 });
  const d = row?.data || {};
  return { ...DEFAULT_SETTINGS, ...d, geofence: { ...DEFAULT_SETTINGS.geofence, ...d.geofence }, payroll: { ...DEFAULT_RATES, ...d.payroll } };
}
async function saveSettings(orgId, input) {
  const now = await getSettings(orgId);
  const next = { ...now };
  if (input.weeklyOffs !== undefined) next.weeklyOffs = C.weekdays()(input.weeklyOffs, 'weeklyOffs');
  if (input.hoursPerDay !== undefined) next.hoursPerDay = C.num(1, 24)(input.hoursPerDay, 'hoursPerDay');
  if (input.geofence) {
    const g = input.geofence;
    next.geofence = { enabled: g.enabled === true, lat: g.lat == null || g.lat === '' ? null : C.num(-90, 90)(g.lat, 'latitude'), lng: g.lng == null || g.lng === '' ? null : C.num(-180, 180)(g.lng, 'longitude'), radius: C.num(20, 50000)(g.radius ?? 200, 'radius') };
    if (next.geofence.enabled && (next.geofence.lat == null || next.geofence.lng == null)) throw bad('Set the office location before turning on location check', 'geofence');
  }
  if (input.payroll) {
    const p = { ...now.payroll };
    for (const k of Object.keys(DEFAULT_RATES)) {
      if (input.payroll[k] === undefined) continue;
      if (typeof DEFAULT_RATES[k] === 'boolean') p[k] = input.payroll[k] === true;
      else if (k === 'ptState') p[k] = C.one(...Object.keys(PT_STATES))(input.payroll[k], k);
      else p[k] = C.num(0, /Pct$/.test(k) ? 100 : 1e7)(input.payroll[k], k);
    }
    next.payroll = p;
  }
  const [row] = await find('setting', orgId, {}, { limit: 1 });
  if (row) await update('setting', row.id, { data: next });
  else await create('setting', orgId, { data: next });
  return next;
}

/** Work calendar of one employee. */
const calendarFor = (settings, holidays, employee) => ({
  weeklyOffs: Array.isArray(employee?.shift?.weeklyOffs) ? employee.shift.weeklyOffs : settings.weeklyOffs,
  holidays,
  location: employee?.location,
});

async function notify(orgId, userIds, { title, message, href, type = 'info' }) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return;
  try {
    await notifyUsers(strapi, { userIds: ids, organizationId: orgId, type, title, message, data: { app: 'people', href } });
  } catch (e) {
    strapi.log.warn(`[people] notification failed: ${e?.message || e}`);
  }
}

/** Logins that should hear about a request: the person's manager, otherwise the organization's owner. */
async function approverUserIds(orgId, employeeId) {
  const e = await strapi.entityService.findOne(uid('employee'), employeeId, { populate: { manager: { populate: { user: { fields: ['id'] } } } } });
  if (e?.manager?.user?.id && e.manager.status !== 'exited') return [e.manager.user.id];
  const org = await strapi.db.query('api::organization.organization').findOne({ where: { id: orgId }, populate: { owner: true } });
  return [org?.owner?.id].filter(Boolean);
}

/** Refuse unless the viewer is HR or leads this person. Nobody decides on their own request. */
function assertCanDecide(viewer, employeeId) {
  const rel = Number(employeeId) === viewer.employeeId ? 'self' : relationTo(viewer, employeeId);
  if (rel === 'self' && viewer.role !== 'owner') throw forbidden('Someone else has to approve your own request');
  if (!rel) throw forbidden();
}

/** Filter that limits a list to what the viewer may see. scope: 'mine' | 'team' | 'all' */
function scopeFilter(viewer, scope) {
  if (scope !== 'mine' && viewer.isHr) return {};
  const ids = scope === 'mine' ? [] : [...viewer.team];
  if (viewer.employeeId && scope !== 'team') ids.push(viewer.employeeId);
  return { employee: { id: { $in: ids.length ? ids : [-1] } } };
}
function requireEmployee(viewer) {
  if (!viewer.employeeId) throw fail(409, 'You have no employee record yet. Ask HR to add you.', 'NO_EMPLOYEE_RECORD');
  return viewer.employeeId;
}

module.exports = { uid, fail, bad, notFound, forbidden, USER_FIELDS, EMP_MINI, personName, mini, C, clean, find, one, create, update, remove, getSettings, saveSettings, calendarFor, notify, approverUserIds, assertCanDecide, scopeFilter, requireEmployee, relId };
