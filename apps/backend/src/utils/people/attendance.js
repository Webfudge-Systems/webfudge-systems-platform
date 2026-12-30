'use strict';

/** Check-in and check-out, the monthly register, attendance requests, leave and holidays. */

const { C, find, one, create, update, uid, fail, bad, forbidden, EMP_MINI, mini, personName, getSettings, calendarFor, notify, approverUserIds, scopeFilter, requireEmployee, relId } = require('./core');
const { relationTo } = require('./access');
const T = require('./time');

const EMP_CAL = { shift: true };
const MAX_SHIFT_HOURS = 20;
const holidaysOf = (orgId) => find('holiday', orgId, {}, { sort: { date: 'asc' } });
const minutesBetween = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000));
const statusFor = (minutes, settings) => (minutes < settings.hoursPerDay * 30 ? 'half_day' : 'present');

/** Changing days that already went through payroll would silently disagree with the payslip. */
async function assertPayrollOpen(orgId, from, to) {
  const [run] = await find('payroll-run', orgId, { status: { $in: ['approved', 'paid'] }, month: { $gte: from.slice(0, 7), $lte: to.slice(0, 7) } }, { limit: 1 });
  if (run) throw fail(409, `Payroll for ${run.month} is already approved. Correct it with a pay adjustment next month.`, 'PAYROLL_CLOSED');
}

/** The row someone can still check out of: today's, or last night's for a night shift. */
async function openRow(orgId, employeeId, now = Date.now()) {
  const [row] = await find('attendance', orgId, { employee: employeeId, checkOut: { $null: true }, checkIn: { $gte: new Date(now - MAX_SHIFT_HOURS * 3600000).toISOString() } }, { sort: { checkIn: 'desc' }, limit: 1 });
  return row || null;
}

async function today(v) {
  if (!v.employeeId) return null;
  const day = T.localDay();
  const [row] = await find('attendance', v.orgId, { employee: v.employeeId, date: day }, { limit: 1 });
  const e = await one('employee', v.orgId, v.employeeId, EMP_CAL);
  const settings = await getSettings(v.orgId);
  return { date: day, row: (await openRow(v.orgId, v.employeeId)) || row || null, shift: e.shift ? { name: e.shift.name, startTime: e.shift.startTime, endTime: e.shift.endTime } : null, needsLocation: settings.geofence.enabled };
}

function checkLocation(settings, input) {
  if (!settings.geofence.enabled) return null;
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  if (input.lat == null || input.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) throw fail(422, 'Allow location access to check in', 'LOCATION_REQUIRED');
  const metres = Math.round(T.distance(settings.geofence, { lat, lng }));
  if (metres > settings.geofence.radius) throw fail(422, `You are ${metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${metres} m`} from the office. Send an attendance request if you are working from somewhere else.`, 'OUTSIDE_OFFICE', { metres });
  return { metres };
}

const busy = new Set();
async function checkIn(v, input) {
  const id = requireEmployee(v);
  const settings = await getSettings(v.orgId);
  const location = checkLocation(settings, input);
  const day = T.localDay();
  const key = `${id}:${day}`;
  if (busy.has(key)) throw fail(409, 'You are already checking in', 'ALREADY_IN');
  busy.add(key); // a double click must not create two rows
  try {
    if (await openRow(v.orgId, id)) throw fail(409, 'You are already checked in', 'ALREADY_IN');
    const [row] = await find('attendance', v.orgId, { employee: id, date: day }, { limit: 1 });
    if (row?.checkIn) throw fail(409, 'You have already checked out today. Send an attendance request to correct it.', 'ALREADY_OUT');
    const e = await one('employee', v.orgId, id, EMP_CAL);
    const now = new Date();
    const data = { date: day, checkIn: now, status: 'present', source: 'web', late: T.isLate(now, e.shift), location, employee: id };
    return row ? update('attendance', row.id, data) : create('attendance', v.orgId, data);
  } finally {
    busy.delete(key);
  }
}
async function checkOut(v, input) {
  const id = requireEmployee(v);
  const row = await openRow(v.orgId, id);
  if (!row) throw fail(409, 'You have not checked in', 'NOT_IN');
  const settings = await getSettings(v.orgId);
  checkLocation(settings, input);
  const now = new Date();
  const workedMinutes = minutesBetween(row.checkIn, now);
  return update('attendance', row.id, { checkOut: now, workedMinutes, status: statusFor(workedMinutes, settings) });
}

/** Writes one day for one person, replacing what is there. Times are HH:MM in the office time zone. */
async function writeDay(orgId, employeeId, { date, inTime, outTime, status, note, source }) {
  const settings = await getSettings(orgId);
  if (settings.payroll.attendanceBased) await assertPayrollOpen(orgId, date, date);
  const e = await one('employee', orgId, employeeId, EMP_CAL, 'Employee');
  const start = inTime ? T.atLocal(date, inTime) : null;
  let end = outTime ? T.atLocal(date, outTime) : null;
  if (start && end && end <= start) end = T.atLocal(T.addDays(date, 1), outTime); // night shift
  const workedMinutes = start && end ? minutesBetween(start, end) : 0;
  if (workedMinutes > MAX_SHIFT_HOURS * 60) throw bad('Check the times: that is more than 20 hours', 'outTime');
  const data = { date, checkIn: status === 'absent' ? null : start, checkOut: status === 'absent' ? null : end, workedMinutes: status === 'absent' ? 0 : workedMinutes, late: status !== 'absent' && T.isLate(start, e.shift), status: status || (start && end ? statusFor(workedMinutes, settings) : 'present'), note, source, employee: e.id };
  const [row] = await find('attendance', orgId, { employee: e.id, date }, { limit: 1 });
  return row ? update('attendance', row.id, data) : create('attendance', orgId, data);
}
async function mark(v, input) {
  const date = C.day()(input.date, 'date');
  if (!date || date > T.localDay()) throw bad('Choose a day up to today', 'date');
  const time = (k) => (input[k] ? C.time()(input[k], k) : null);
  return writeDay(v.orgId, input.employee, { date, inTime: time('inTime'), outTime: time('outTime'), status: input.status ? C.one('present', 'half_day', 'absent')(input.status, 'status') : null, note: C.str(200)(input.note, 'note'), source: 'hr' });
}

/** Month register. Each day: present | half_day | absent | leave | holiday | off | missing | null (future or not employed). */
async function register(v, q) {
  const month = T.isMonth(q.month) ? q.month : T.localDay().slice(0, 7);
  const days = require('./pay').monthDays(month);
  const [from, to] = [days[0], days[days.length - 1]];
  const scope = q.scope === 'mine' ? 'mine' : 'team';
  const ids = scope === 'mine' ? [v.employeeId || -1] : v.isHr ? null : [...v.team];
  const base = { ...(ids ? { id: { $in: ids.length ? ids : [-1] } } : {}), $or: [{ exitOn: { $null: true } }, { exitOn: { $gte: from } }] };
  const [settings, holidays, people, rows, leaves] = await Promise.all([
    getSettings(v.orgId), holidaysOf(v.orgId),
    find('employee', v.orgId, base, { populate: EMP_CAL, sort: { firstName: 'asc' } }),
    find('attendance', v.orgId, { date: { $gte: from, $lte: to } }, { populate: { employee: { fields: ['id'] } } }),
    find('leave-request', v.orgId, { status: 'approved', fromDate: { $lte: to }, toDate: { $gte: from } }, { populate: { employee: { fields: ['id'] } } }),
  ]);
  const byKey = new Map(rows.map((r) => [`${relId(r.employee)}:${r.date}`, r]));
  const now = T.localDay();
  return {
    month,
    employees: people.map((e) => {
      const cal = calendarFor(settings, holidays, e);
      const working = new Set(T.workingDays({ ...cal, from, to }));
      const off = new Set(holidays.filter((h) => T.holidayApplies(h, e.location)).map((h) => h.date));
      const mine = leaves.filter((l) => relId(l.employee) === e.id);
      const cells = days.map((d) => {
        if (d > now || (e.joinedOn && d < e.joinedOn) || (e.exitOn && d > e.exitOn)) return null;
        const r = byKey.get(`${e.id}:${d}`);
        const leave = working.has(d) && mine.find((l) => l.fromDate <= d && l.toDate >= d);
        if (r && !(leave && r.status === 'absent')) return { date: d, state: r.status, checkIn: r.checkIn, checkOut: r.checkOut, minutes: r.workedMinutes, late: r.late, note: r.note };
        if (leave) return { date: d, state: 'leave' };
        if (off.has(d)) return { date: d, state: 'holiday' };
        if (!working.has(d)) return { date: d, state: 'off' };
        return { date: d, state: d === now ? 'pending' : 'missing' };
      });
      const n = (s) => cells.filter((x) => x && s.includes(x.state)).length;
      return { ...mini(e), days: cells, present: n(['present']) + n(['half_day']) / 2, leave: n(['leave']), missing: n(['missing', 'absent']), late: cells.filter((x) => x?.late).length, minutes: cells.reduce((s, x) => s + (x?.minutes || 0), 0) };
    }),
  };
}

async function requestDay(v, input) {
  const id = requireEmployee(v);
  const date = C.day()(input.date, 'date');
  if (!date || date > T.localDay()) throw bad('Choose a day up to today', 'date');
  const reason = C.str(500)(input.reason, 'reason');
  if (!reason) throw bad('Add a reason', 'reason');
  const inTime = C.time()(input.inTime, 'inTime');
  const outTime = C.time()(input.outTime, 'outTime');
  if ((await find('attendance-request', v.orgId, { employee: id, date, status: 'pending' }, { limit: 1 })).length) throw fail(409, 'You already have a request for this day', 'DUPLICATE');
  let end = T.atLocal(date, outTime);
  const start = T.atLocal(date, inTime);
  if (end <= start) end = T.atLocal(T.addDays(date, 1), outTime);
  const row = await create('attendance-request', v.orgId, { date, checkIn: start, checkOut: end, reason, status: 'pending', employee: id });
  await notify(v.orgId, await approverUserIds(v.orgId, id), { title: 'Attendance request', message: `A request for ${date} needs your approval`, href: '/approvals' });
  return row;
}
const requests = (v, q) => find('attendance-request', v.orgId, scopeFilter(v, q.scope), { populate: { employee: EMP_MINI }, sort: { date: 'desc' }, limit: 500 }).then((rows) => rows.map((r) => ({ ...r, employee: mini(r.employee) })));

// Leave

const leaveTypes = (orgId, all) => find('leave-type', orgId, all ? {} : { active: true }, { sort: { id: 'asc' } });

/** Balances of one person for every active leave type. */
async function balances(orgId, employeeId, onDay) {
  const [settings, holidays, types, e, reqs] = await Promise.all([getSettings(orgId), holidaysOf(orgId), leaveTypes(orgId), one('employee', orgId, employeeId, EMP_CAL, 'Employee'), find('leave-request', orgId, { employee: employeeId }, { populate: { leaveType: { fields: ['id'] } } })]);
  const cal = calendarFor(settings, holidays, e);
  return types.map((t) => ({
    id: t.id, name: t.name, code: t.code, paid: t.paid,
    ...(t.paid ? T.leaveBalance({ type: t, joinedOn: e.joinedOn, trackedFrom: T.localDay(e.createdAt), opening: e.openingLeave?.[t.code], requests: reqs.filter((r) => relId(r.leaveType) === t.id), cal, today: onDay || T.localDay() }) : { carried: 0, granted: null, available: null, pending: 0, used: reqs.filter((r) => relId(r.leaveType) === t.id && r.status === 'approved' && r.fromDate.slice(0, 4) === T.localDay().slice(0, 4)).reduce((s, r) => s + Number(r.days), 0) }),
  }));
}
async function balancesFor(v, employeeId) {
  const id = employeeId ? Number(employeeId) : requireEmployee(v);
  if (!relationTo(v, id)) throw forbidden();
  return balances(v.orgId, id);
}

/** Checks a leave request without saving it. Shared by the form preview, the API and Fudge Nexa. */
async function planLeave(orgId, employeeId, input) {
  const fromDate = C.day()(input.fromDate, 'fromDate');
  const toDate = C.day()(input.toDate || input.fromDate, 'toDate');
  if (!fromDate || !toDate) throw bad('Choose the dates', 'fromDate');
  if (toDate < fromDate) throw bad('The last day is before the first day', 'toDate');
  if (T.addDays(fromDate, 180) < toDate) throw bad('A request can cover up to 180 days', 'toDate');
  const halfDay = input.halfDay === true;
  if (halfDay && fromDate !== toDate) throw bad('A half day covers one date', 'halfDay');
  const type = await one('leave-type', orgId, relId(input.leaveType), {}, 'Leave type');
  if (!type.active) throw bad('This leave type is no longer used', 'leaveType');
  const [settings, holidays, e] = await Promise.all([getSettings(orgId), holidaysOf(orgId), one('employee', orgId, employeeId, EMP_CAL, 'Employee')]);
  if (e.status === 'exited') throw bad('This person has left');
  if (e.joinedOn && fromDate < e.joinedOn) throw bad('These dates are before the joining date', 'fromDate');
  const days = T.requestDays({ fromDate, toDate, halfDay }, calendarFor(settings, holidays, e));
  if (!days) throw bad('Those dates are already days off', 'fromDate');
  const clash = await find('leave-request', orgId, { employee: e.id, status: { $in: ['pending', 'approved'] }, fromDate: { $lte: toDate }, toDate: { $gte: fromDate } }, { limit: 1 });
  if (clash.length) throw fail(409, `There is already a leave request for ${clash[0].fromDate}${clash[0].toDate !== clash[0].fromDate ? ` to ${clash[0].toDate}` : ''}`, 'OVERLAP');
  let available = null;
  if (type.paid) {
    const now = T.localDay();
    available = (await balances(orgId, e.id, fromDate > now ? fromDate : now)).find((b) => b.id === type.id).available;
    if (days > available) throw fail(422, `${type.name}: ${available} days left, this request needs ${days}.`, 'NO_BALANCE', { available, days });
  } else await assertPayrollOpen(orgId, fromDate, toDate);
  return { type, employee: e, fromDate, toDate, halfDay, days, available };
}
async function requestLeave(v, input) {
  const forOther = v.isHr && input.employee && Number(relId(input.employee)) !== v.employeeId;
  const id = forOther ? Number(relId(input.employee)) : requireEmployee(v);
  const p = await planLeave(v.orgId, id, input);
  const row = await create('leave-request', v.orgId, { fromDate: p.fromDate, toDate: p.toDate, halfDay: p.halfDay, days: p.days, reason: C.str(500)(input.reason, 'reason'), status: 'pending', leaveType: p.type.id, employee: id });
  await notify(v.orgId, await approverUserIds(v.orgId, id), { title: 'Leave request', message: `${personName(p.employee)} asked for ${p.days} ${p.days === 1 ? 'day' : 'days'} of ${p.type.name}`, href: '/approvals' });
  return { ...row, leaveType: { id: p.type.id, name: p.type.name } };
}
const leaveList = (v, q) => find('leave-request', v.orgId, { ...scopeFilter(v, q.scope), ...(q.status ? { status: q.status } : {}), ...(q.employee ? { $and: [{ employee: Number(q.employee) }] } : {}) }, { populate: { employee: EMP_MINI, leaveType: { fields: ['id', 'name', 'code', 'paid'] } }, sort: { fromDate: 'desc' }, limit: 1000 }).then((rows) => rows.map((r) => ({ ...r, employee: mini(r.employee) })));

async function cancelLeave(v, id) {
  const r = await one('leave-request', v.orgId, id, { employee: { fields: ['id'] }, leaveType: true }, 'Leave request');
  const own = relId(r.employee) === v.employeeId;
  if (!own && !v.isHr) throw forbidden();
  if (!['pending', 'approved'].includes(r.status)) throw fail(409, 'This request is already closed', 'CLOSED');
  if (r.status === 'approved' && !v.isHr && r.fromDate <= T.localDay()) throw fail(409, 'This leave has started. Ask HR to change it.', 'STARTED');
  if (r.status === 'approved' && r.leaveType && !r.leaveType.paid) await assertPayrollOpen(v.orgId, r.fromDate, r.toDate);
  return update('leave-request', r.id, { status: 'cancelled' });
}

/** Everyone away between two days. Names and dates only: the type and reason stay private. */
async function away(orgId, from, to) {
  const rows = await find('leave-request', orgId, { status: 'approved', fromDate: { $lte: to }, toDate: { $gte: from } }, { populate: { employee: EMP_MINI }, sort: { fromDate: 'asc' } });
  return rows.filter((r) => r.employee && r.employee.status !== 'exited').map((r) => ({ id: r.id, employee: mini(r.employee), fromDate: r.fromDate, toDate: r.toDate, halfDay: r.halfDay }));
}
async function calendar(v, q) {
  const month = T.isMonth(q.month) ? q.month : T.localDay().slice(0, 7);
  const days = require('./pay').monthDays(month);
  const [from, to] = [days[0], days[days.length - 1]];
  return { month, away: await away(v.orgId, from, to), holidays: (await holidaysOf(v.orgId)).filter((h) => h.date >= from && h.date <= to) };
}

module.exports = { today, checkIn, checkOut, mark, writeDay, register, requestDay, requests, leaveTypes, balances, balancesFor, planLeave, requestLeave, leaveList, cancelLeave, away, calendar, holidaysOf, assertPayrollOpen };
