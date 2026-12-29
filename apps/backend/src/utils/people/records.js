'use strict';

/** Everything that is a simple list: assets, policies, letters, shifts, holidays, leave types, expenses, helpdesk, kudos, reviews, documents, adjustments and checklists. */

const { C, clean, find, one, create, update, remove, uid, fail, bad, forbidden, EMP_MINI, USER_FIELDS, mini, personName, notify, approverUserIds, scopeFilter, requireEmployee, assertCanDecide, relId } = require('./core');
const { relationTo } = require('./access');
const A = require('./attendance');
const T = require('./time');

const EMP = C.ref(uid('employee'));
const withEmp = { employee: EMP_MINI };

/**
 * kind → { spec, required, write, read, populate, sort }
 * read:  'all' everyone in the organization, 'scoped' own + team (HR sees all), 'hr'
 * write: 'hr' (people who manage records) | 'own' (the person themselves; HR too)
 */
const KINDS = {
  asset: { spec: { name: C.str(120), tag: C.str(60), category: C.str(60), status: C.one('available', 'assigned', 'repair', 'retired'), assignedOn: C.day(), notes: C.str(500), employee: EMP }, required: ['name'], read: 'scoped', populate: withEmp, sort: { name: 'asc' } },
  policy: { spec: { title: C.str(160), category: C.str(60), body: C.str(50000), requiresAck: C.bool(), status: C.one('draft', 'published') }, required: ['title'], read: 'all', sort: { title: 'asc' } },
  letter: { spec: { type: C.one('offer', 'appointment', 'experience', 'relieving', 'salary_certificate', 'other'), title: C.str(160), body: C.str(20000), issuedOn: C.day(), employee: EMP }, required: ['title', 'body', 'employee'], read: 'scoped', populate: withEmp, sort: { issuedOn: 'desc' } },
  shift: { spec: { name: C.str(60), startTime: C.time(), endTime: C.time(), graceMinutes: C.num(0, 240), weeklyOffs: C.weekdays() }, required: ['name', 'startTime', 'endTime'], read: 'all', sort: { name: 'asc' } },
  holiday: { spec: { name: C.str(80), date: C.day(), location: C.str(80) }, required: ['name', 'date'], read: 'all', sort: { date: 'asc' } },
  'leave-type': { spec: { name: C.str(60), code: (v, f) => { const s = String(v ?? '').trim().toUpperCase(); if (!/^[A-Z0-9]{1,8}$/.test(s)) throw bad(`${f} must be 1 to 8 letters or numbers`, f); return s; }, annualDays: C.num(0, 365), accrual: C.one('yearly', 'monthly'), paid: C.bool(), carryForwardMax: C.num(0, 365), active: C.bool() }, required: ['name', 'code'], read: 'all', sort: { id: 'asc' } },
  expense: { spec: { title: C.str(160), category: C.one('travel', 'fuel', 'food', 'stay', 'supplies', 'software', 'other'), amount: C.num(1, 1e7), spentOn: C.day(), notes: C.str(500), receiptUrl: C.url(), project: C.ref('api::project.project') }, required: ['title', 'amount', 'spentOn'], write: 'own', read: 'scoped', populate: { ...withEmp, project: { fields: ['id', 'name'] } }, sort: { spentOn: 'desc' } },
  ticket: { spec: { subject: C.str(160), category: C.one('payroll', 'leave', 'documents', 'assets', 'policy', 'grievance', 'other'), description: C.str(4000), priority: C.one('low', 'normal', 'high') }, required: ['subject'], write: 'own', read: 'own', populate: withEmp, sort: { createdAt: 'desc' } },
  kudos: { spec: { message: C.str(500), badge: C.str(40), employee: EMP }, required: ['message', 'employee'], write: 'own', read: 'all', populate: { ...withEmp, fromEmployee: EMP_MINI }, sort: { createdAt: 'desc' } },
  review: { spec: { cycle: C.str(80), dueOn: C.day(), employee: EMP, reviewer: EMP }, required: ['cycle', 'employee'], read: 'scoped', populate: { ...withEmp, reviewer: EMP_MINI }, sort: { createdAt: 'desc' } },
  document: { spec: { title: C.str(160), kind: C.str(40), url: C.url(), fileId: C.num(1, 1e12), employee: EMP }, required: ['title', 'url'], write: 'own', read: 'own', populate: withEmp, sort: { createdAt: 'desc' } },
  'pay-adjustment': { spec: { label: C.str(80), type: C.one('earning', 'deduction'), amount: C.num(1, 1e8), startMonth: C.month(), months: C.num(1, 60), employee: EMP }, required: ['label', 'type', 'amount', 'startMonth', 'employee'], read: 'hr', populate: withEmp, sort: { startMonth: 'desc' } },
  checklist: { spec: {}, read: 'scoped', populate: withEmp, sort: { dueOn: 'asc' } },
};

/** Removes what a reader should not see, and flattens people. */
function shape(kind, r, v) {
  const out = { ...r };
  if (r.employee) out.employee = mini(r.employee);
  if (r.fromEmployee !== undefined) out.fromEmployee = mini(r.fromEmployee);
  if (r.reviewer !== undefined) out.reviewer = mini(r.reviewer);
  if (kind === 'review') {
    const mine = relId(r.employee) === v.employeeId;
    const reviewer = relId(r.reviewer) === v.employeeId;
    if (mine && r.status !== 'shared') for (const k of ['strengths', 'improvements', 'rating']) out[k] = null;
    if (!mine && r.status === 'self') out.selfReview = null;
    out.canSelf = mine && r.status === 'self';
    out.canReview = r.status === 'manager' && !mine && (reviewer || v.isHr);
  }
  return out;
}

async function list(kind, v, q = {}) {
  const k = KINDS[kind];
  if (k.read === 'hr' && !v.isHr) throw forbidden();
  let filters = {};
  if (k.read === 'scoped') {
    filters = scopeFilter(v, q.scope);
    if (kind === 'review' && !v.isHr && q.scope !== 'mine') filters = { $or: [filters, { reviewer: v.employeeId || -1 }] };
  }
  if (k.read === 'own') filters = scopeFilter(v, v.isHr && q.scope !== 'mine' ? 'all' : 'mine');
  if (kind === 'policy' && !v.isHr) filters.status = 'published';
  const and = [];
  if (q.employee) and.push({ employee: Number(q.employee) });
  if (q.status) and.push({ status: String(q.status) });
  if (q.type) and.push({ type: String(q.type) });
  const rows = await find(kind, v.orgId, and.length ? { $and: [filters, ...and].filter((x) => Object.keys(x).length) } : filters, { populate: k.populate, sort: k.sort, limit: 2000 });
  const out = rows.map((r) => shape(kind, r, v));
  if (kind !== 'policy') return out;
  const [acks, people] = await Promise.all([find('policy-ack', v.orgId, {}, { populate: { policy: { fields: ['id'] }, employee: { fields: ['id', 'status'] } } }), v.isHr ? strapi.db.query(uid('employee')).count({ where: { organization: v.orgId, status: { $in: ['active', 'onboarding', 'notice'] } } }) : 0]);
  return out.map((p) => {
    const mine = acks.filter((a) => relId(a.policy) === p.id && a.version === p.version);
    return { ...p, acknowledged: mine.some((a) => relId(a.employee) === v.employeeId), ...(v.isHr ? { ackCount: mine.filter((a) => a.employee?.status !== 'exited').length, people } : {}) };
  });
}

const TICKET_DAYS = { high: 1, normal: 3, low: 5 };

async function save(kind, v, id, input) {
  const k = KINDS[kind];
  const own = k.write === 'own';
  if (!own && !v.isHr) throw forbidden();
  const cur = id ? await one(kind, v.orgId, id, k.populate) : null;
  const data = await clean(v.orgId, k.spec, input, { required: cur ? k.required.filter((f) => input[f] !== undefined) : k.required });
  if (cur && own && kind !== 'expense' && !(v.isHr && kind === 'document')) throw forbidden('This cannot be edited');

  if (kind === 'expense') {
    if (cur && (relId(cur.employee) !== v.employeeId || cur.status !== 'pending')) throw fail(409, 'Only your own pending claims can be changed', 'CLOSED');
    if (data.spentOn && data.spentOn > T.localDay()) throw bad('The date is in the future', 'spentOn');
    if (!cur) Object.assign(data, { employee: requireEmployee(v), status: 'pending' });
  }
  if (kind === 'ticket') Object.assign(data, { employee: requireEmployee(v), status: 'open', replies: [], dueAt: new Date(Date.now() + TICKET_DAYS[data.priority || 'normal'] * 86400000) });
  if (kind === 'kudos') { data.fromEmployee = requireEmployee(v); if (data.employee === v.employeeId) throw bad('Kudos go to someone else', 'employee'); }
  if (kind === 'document') {
    if (!cur && !v.isHr) data.employee = requireEmployee(v);
    if (!cur && !data.employee) throw bad('employee is required', 'employee');
    if (!v.isHr && data.employee !== v.employeeId) throw forbidden();
    data.uploadedBy = v.userId;
  }
  if (kind === 'letter' && !cur) Object.assign(data, { issuedBy: v.userId, issuedOn: data.issuedOn || T.localDay() });
  if (kind === 'asset') {
    if (data.employee) { data.status = 'assigned'; data.assignedOn = data.assignedOn || cur?.assignedOn || T.localDay(); }
    else if (data.employee === null || (data.status && data.status !== 'assigned')) { data.employee = null; data.assignedOn = null; if (!data.status || data.status === 'assigned') data.status = 'available'; }
    else if (data.status === 'assigned' && !relId(cur?.employee)) throw bad('Choose who has it', 'employee');
  }
  if (kind === 'policy') {
    if (data.status === 'published' && cur?.status !== 'published') data.publishedOn = T.localDay();
    // New wording needs a new acknowledgement.
    if (cur?.status === 'published' && data.body !== undefined && (data.body || '') !== (cur.body || '')) data.version = cur.version + 1;
  }
  if (kind === 'review' && !cur) {
    if (!data.reviewer) data.reviewer = relId((await one('employee', v.orgId, data.employee, { manager: { fields: ['id'] } })).manager);
    if (!data.reviewer) throw bad('Choose a reviewer: this person has no manager', 'reviewer');
    if (data.reviewer === data.employee) throw bad('Someone else has to write the review', 'reviewer');
  }
  if (kind === 'leave-type') {
    const code = data.code || cur?.code;
    if (code && (await find(kind, v.orgId, { code, ...(cur ? { id: { $ne: cur.id } } : {}) }, { limit: 1 })).length) throw bad(`The code ${code} is already used`, 'code');
  }
  const row = cur ? await update(kind, cur.id, data) : await create(kind, v.orgId, data);
  await announce(kind, v, row, data, cur);
  return shape(kind, await one(kind, v.orgId, row.id, k.populate), v);
}

async function announce(kind, v, row, data, cur) {
  const userOf = async (id) => relId((await one('employee', v.orgId, id, { user: { fields: ['id'] } })).user);
  if (kind === 'expense' && !cur) return notify(v.orgId, await approverUserIds(v.orgId, data.employee), { title: 'Expense claim', message: `${data.title} needs your approval`, href: '/approvals' });
  if (kind === 'letter' && !cur) return notify(v.orgId, [await userOf(data.employee)], { title: 'New letter', message: data.title, href: '/me' });
  if (kind === 'kudos') return notify(v.orgId, [await userOf(data.employee)], { type: 'success', title: 'You received kudos', message: data.message, href: '/performance' });
  if (kind === 'review' && !cur) return notify(v.orgId, [await userOf(data.employee)], { title: 'Review started', message: `Write your self review for ${data.cycle}`, href: '/performance' });
  if (kind === 'ticket') return notify(v.orgId, [relId((await strapi.db.query('api::organization.organization').findOne({ where: { id: v.orgId }, populate: { owner: true } }))?.owner)].filter((u) => u !== v.userId), { title: 'New HR request', message: data.category === 'grievance' ? 'A confidential request was sent' : data.subject, href: '/helpdesk' });
  return null;
}

async function destroy(kind, v, id) {
  const k = KINDS[kind];
  const row = await one(kind, v.orgId, id, k.populate);
  if (kind === 'expense') { if (relId(row.employee) !== v.employeeId || row.status !== 'pending') throw fail(409, 'Only your own pending claims can be deleted', 'CLOSED'); }
  else if (kind === 'kudos') { if (relId(row.fromEmployee) !== v.employeeId && !v.isHr) throw forbidden(); }
  else if (!v.isHr) throw forbidden();
  if (kind === 'ticket' || kind === 'checklist') throw forbidden('This cannot be deleted');
  if (kind === 'leave-type' && await strapi.db.query(uid('leave-request')).count({ where: { organization: v.orgId, leaveType: row.id } })) throw fail(409, 'People have used this leave type. Turn it off instead.', 'IN_USE');
  if (kind === 'policy') for (const a of await find('policy-ack', v.orgId, { policy: row.id }, { fields: ['id'] })) await remove('policy-ack', a.id);
  await remove(kind, row.id);
  return { deleted: true };
}

async function acknowledge(v, id) {
  const employee = requireEmployee(v);
  const p = await one('policy', v.orgId, id, {}, 'Policy');
  if (p.status !== 'published') throw fail(404, 'Policy not found');
  if (!(await find('policy-ack', v.orgId, { policy: p.id, employee, version: p.version }, { limit: 1 })).length) await create('policy-ack', v.orgId, { policy: p.id, employee, version: p.version, acknowledgedAt: new Date() });
  return { acknowledged: true };
}

async function replyTicket(v, id, input) {
  const t = await one('ticket', v.orgId, id, { employee: { populate: { user: { fields: ['id'] } } } }, 'Request');
  const own = relId(t.employee) === v.employeeId;
  if (!own && !v.isHr) throw fail(404, 'Request not found');
  const data = {};
  const message = C.str(4000)(input.message, 'message');
  if (message) data.replies = [...(t.replies || []), { by: own ? 'employee' : 'hr', userId: v.userId, name: v.userName, message, at: new Date().toISOString() }];
  if (input.status) {
    data.status = C.one('open', 'in_progress', 'resolved')(input.status, 'status');
    if (data.status === 'in_progress' && !v.isHr) throw forbidden();
    data.resolvedAt = data.status === 'resolved' ? new Date() : null;
  } else if (message && !own && t.status === 'open') data.status = 'in_progress';
  if (!Object.keys(data).length) throw bad('Write a message', 'message');
  await update('ticket', t.id, data);
  if (!own) await notify(v.orgId, [relId(t.employee?.user)], { title: data.status === 'resolved' ? 'Your HR request is resolved' : 'HR replied', message: t.subject, href: '/helpdesk' });
  return shape('ticket', await one('ticket', v.orgId, t.id, KINDS.ticket.populate), v);
}

async function writeReview(v, id, input) {
  const r = await one('review', v.orgId, id, { employee: { populate: { user: { fields: ['id'] } } }, reviewer: { populate: { user: { fields: ['id'] } } } }, 'Review');
  const mine = relId(r.employee) === v.employeeId;
  const data = {};
  if (mine) {
    if (r.status !== 'self') throw fail(409, 'Your self review is already sent', 'CLOSED');
    data.selfReview = C.str(8000)(input.selfReview, 'selfReview');
    if (input.submit) { if (!data.selfReview) throw bad('Write your self review first', 'selfReview'); data.status = 'manager'; }
  } else {
    if (!v.isHr && relId(r.reviewer) !== v.employeeId) throw forbidden();
    if (r.status !== 'manager') throw fail(409, r.status === 'self' ? 'Waiting for the self review' : 'This review is already shared', 'CLOSED');
    Object.assign(data, await clean(v.orgId, { strengths: C.str(8000), improvements: C.str(8000), rating: C.num(1, 5) }, input));
    if (input.submit) { if (!data.strengths || !data.rating) throw bad('Add what went well and a rating', data.rating ? 'strengths' : 'rating'); data.status = 'shared'; }
  }
  await update('review', r.id, data);
  if (data.status) await notify(v.orgId, [relId(mine ? r.reviewer?.user : r.employee?.user)], { title: mine ? 'Self review ready' : 'Your review is ready', message: mine ? `${personName(r.employee)} finished the self review for ${r.cycle}` : r.cycle, href: '/performance' });
  return shape('review', await one('review', v.orgId, r.id, KINDS.review.populate), v);
}

async function toggleItem(v, id, input) {
  const c = await one('checklist', v.orgId, id, { employee: true }, 'Checklist');
  if (!v.isHr) throw forbidden();
  const list = (c.items || []).map((i) => (i.key === input.key ? { ...i, done: input.done === true, at: input.done === true ? new Date().toISOString() : null } : i));
  const done = list.length > 0 && list.every((i) => i.done);
  await update('checklist', c.id, { items: list, status: done ? 'done' : 'open' });
  if (c.type === 'onboarding' && done && c.employee?.status === 'onboarding') await update('employee', c.employee.id, { status: 'active' });
  return shape('checklist', await one('checklist', v.orgId, c.id, KINDS.checklist.populate), v);
}

/** Starting text for a letter. HR edits it before issuing. */
async function letterDraft(v, input) {
  const e = await one('employee', v.orgId, relId(input.employee), { department: { fields: ['name'] } }, 'Employee');
  const type = C.one('offer', 'appointment', 'experience', 'relieving', 'salary_certificate', 'other')(input.type, 'type');
  const day = (d) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '________');
  const name = personName(e);
  const role = e.designation || '________';
  const org = v.orgName || 'our company';
  const salary = type === 'salary_certificate' || type === 'offer' || type === 'appointment' ? require('./payroll').currentSalary(await find('salary', v.orgId, { employee: e.id }), '9999-12-31') : null;
  const ctc = salary ? `₹${Number(salary.annualCtc).toLocaleString('en-IN')}` : '₹________';
  const T0 = {
    offer: ['Offer letter', `Dear ${name},\n\nWe are pleased to offer you the position of ${role} at ${org}. Your joining date is ${day(e.joinedOn)} and your annual cost to company is ${ctc}.\n\nPlease reply to accept this offer.`],
    appointment: ['Appointment letter', `Dear ${name},\n\nYou are appointed as ${role} at ${org} from ${day(e.joinedOn)}. Your annual cost to company is ${ctc}. Company policies apply from your first day.\n\nWelcome to the team.`],
    experience: ['Experience letter', `To whom it may concern,\n\n${name} worked with ${org} as ${role} from ${day(e.joinedOn)} to ${day(e.exitOn)}.\n\nWe wish them well in their future work.`],
    relieving: ['Relieving letter', `Dear ${name},\n\nYour resignation has been accepted and you are relieved from your duties as ${role} at ${org} at the end of ${day(e.exitOn)}.\n\nThank you for your work with us.`],
    salary_certificate: ['Salary certificate', `To whom it may concern,\n\n${name} is employed with ${org} as ${role} since ${day(e.joinedOn)}. The current annual cost to company is ${ctc}.\n\nThis certificate is issued at the employee's request.`],
    other: ['Letter', `Dear ${name},\n\n`],
  }[type];
  return { title: T0[0], body: `${T0[1]}${type === 'other' ? '' : `\n\nFor ${org}`}` };
}

// Approvals: one inbox for leave, attendance and expenses.

const DECIDABLE = { leave: 'leave-request', attendance: 'attendance-request', expense: 'expense' };

async function approvals(v) {
  if (!v.can('approvals')) return [];
  const not = (rows) => rows.filter((r) => relId(r.employee) && (v.role === 'owner' || relId(r.employee) !== v.employeeId));
  const f = { ...scopeFilter(v, 'team'), status: 'pending' };
  const [leave, att, exp] = await Promise.all([
    find('leave-request', v.orgId, f, { populate: { ...withEmp, leaveType: { fields: ['name'] } } }),
    find('attendance-request', v.orgId, f, { populate: withEmp }),
    find('expense', v.orgId, f, { populate: { ...withEmp, project: { fields: ['id', 'name'] } } }),
  ]);
  const base = (kind, r) => ({ kind, id: r.id, employee: mini(r.employee), createdAt: r.createdAt });
  return [
    ...not(leave).map((r) => ({ ...base('leave', r), title: r.leaveType?.name || 'Leave', fromDate: r.fromDate, toDate: r.toDate, days: Number(r.days), note: r.reason })),
    ...not(att).map((r) => ({ ...base('attendance', r), title: 'Attendance', fromDate: r.date, toDate: r.date, checkIn: r.checkIn, checkOut: r.checkOut, note: r.reason })),
    ...not(exp).map((r) => ({ ...base('expense', r), title: r.title, fromDate: r.spentOn, toDate: r.spentOn, amount: Number(r.amount), category: r.category, receiptUrl: r.receiptUrl, project: r.project, note: r.notes })),
  ].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
}

async function decideOne(v, kind, id, approve, note) {
  const table = DECIDABLE[kind];
  if (!table) throw bad('Unknown request', 'kind');
  const r = await one(table, v.orgId, id, { employee: { populate: { user: { fields: ['id'] } } }, ...(kind === 'leave' ? { leaveType: true } : {}) }, 'Request');
  assertCanDecide(v, relId(r.employee));
  if (r.status !== 'pending') throw fail(409, 'This request is already decided', 'CLOSED');
  if (approve && kind === 'leave' && r.leaveType && !r.leaveType.paid) await A.assertPayrollOpen(v.orgId, r.fromDate, r.toDate);
  // Two approvers clicking at once: only the first one counts.
  const { count } = await strapi.db.query(uid(table)).updateMany({ where: { id: r.id, status: 'pending' }, data: { status: approve ? 'approved' : 'rejected', decidedAt: new Date(), decisionNote: note } });
  if (!count) throw fail(409, 'This request is already decided', 'CLOSED');
  await update(table, r.id, { decidedBy: v.userId });
  if (approve && kind === 'attendance') {
    const hhmm = (at) => { const m = T.localMinutes(at); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
    try {
      await A.writeDay(v.orgId, relId(r.employee), { date: r.date, inTime: hhmm(r.checkIn), outTime: hhmm(r.checkOut), note: C.str(200)(String(r.reason || '').slice(0, 200), 'note'), source: 'request' });
    } catch (e) {
      await update(table, r.id, { status: 'pending', decidedAt: null, decidedBy: null, decisionNote: null });
      throw e;
    }
  }
  const what = { leave: `Leave from ${r.fromDate}`, attendance: `Attendance for ${r.date}`, expense: r.title }[kind];
  await notify(v.orgId, [relId(r.employee?.user)], { type: approve ? 'success' : 'warning', title: approve ? 'Request approved' : 'Request declined', message: [what, note].filter(Boolean).join(': '), href: { leave: '/leave', attendance: '/attendance', expense: '/expenses' }[kind] });
  return { kind, id: r.id, ok: true };
}
async function decide(v, input) {
  if (!v.can('approvals')) throw forbidden();
  const rows = Array.isArray(input.items) ? input.items.slice(0, 200) : [];
  if (!rows.length) throw bad('Choose at least one request', 'items');
  const approve = C.one('approve', 'reject')(input.action, 'action') === 'approve';
  const note = C.str(200)(input.note, 'note');
  if (rows.length === 1) return { results: [await decideOne(v, rows[0].kind, rows[0].id, approve, note)] };
  const results = [];
  for (const x of rows) results.push(await decideOne(v, x.kind, x.id, approve, note).catch((e) => { if (!e.status) throw e; return { kind: x.kind, id: x.id, ok: false, message: e.message }; }));
  return { results };
}

module.exports = { KINDS, list, save, destroy, acknowledge, replyTicket, writeReview, toggleItem, letterDraft, approvals, decide, USER_FIELDS, relationTo };
