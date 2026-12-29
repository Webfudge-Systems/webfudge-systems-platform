'use strict';

/** Salaries, monthly payroll runs, payslips and the bank payout file. Arithmetic lives in ./pay. */

const { C, clean, find, one, create, update, remove, uid, fail, bad, forbidden, EMP_MINI, mini, personName, getSettings, calendarFor, notify, relId } = require('./core');
const P = require('./pay');
const S = require('./secure');
const T = require('./time');

const lastDay = (month) => `${month}-${String(P.daysInMonth(month)).padStart(2, '0')}`;
const byEmployee = (rows) => rows.reduce((m, r) => { const id = relId(r.employee); if (id) m.set(id, [...(m.get(id) || []), r]); return m; }, new Map());
const currentSalary = (rows, day = T.localDay()) => (rows || []).filter((s) => s.effectiveFrom <= day).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom)).pop() || null;

async function salaries(v) {
  const [people, rows] = await Promise.all([find('employee', v.orgId, { status: { $ne: 'exited' } }, { sort: { firstName: 'asc' } }), find('salary', v.orgId, {}, { populate: { employee: { fields: ['id'] } } })]);
  const map = byEmployee(rows);
  return people.map((e) => {
    const all = map.get(e.id) || [];
    const now = currentSalary(all);
    const next = all.filter((s) => s.effectiveFrom > T.localDay()).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0];
    return { employee: mini(e), hasBank: Boolean(e.secureHints?.bankAccount && e.secureHints?.bankIfsc), hasPan: Boolean(e.secureHints?.pan), annualCtc: now?.annualCtc ?? null, components: now?.components || null, effectiveFrom: now?.effectiveFrom || null, next: next ? { annualCtc: next.annualCtc, effectiveFrom: next.effectiveFrom } : null };
  });
}
/** Every salary someone has had, newest first. */
async function salaryHistory(v, employeeId) {
  if (!v.isHr && Number(employeeId) !== v.employeeId) throw forbidden();
  return find('salary', v.orgId, { employee: Number(employeeId) }, { sort: { effectiveFrom: 'desc' } });
}
async function previewSalary(v, input) {
  const { payroll } = await getSettings(v.orgId);
  const e = input.employee ? await one('employee', v.orgId, relId(input.employee), {}, 'Employee') : {};
  return P.splitCtc(C.num(1, 1e9)(input.annualCtc, 'annualCtc'), payroll, { pfEnabled: e.pfEnabled !== false });
}
async function setSalary(v, input) {
  const data = await clean(v.orgId, { employee: C.ref(uid('employee')), effectiveFrom: C.day(), annualCtc: C.num(1, 1e9), note: C.str(200) }, input, { required: ['employee', 'effectiveFrom', 'annualCtc'] });
  if (data.employee === v.employeeId && v.role === 'hr') throw forbidden('An admin has to change your own salary');
  const [closed] = await find('payroll-run', v.orgId, { status: { $in: ['approved', 'paid'] }, month: { $gte: data.effectiveFrom.slice(0, 7) } }, { limit: 1, sort: { month: 'desc' } });
  if (closed) throw fail(409, `Payroll for ${closed.month} is already approved. Start the new salary after that month and pay any arrears as an adjustment.`, 'PAYROLL_CLOSED');
  data.components = await previewSalary(v, data);
  const [same] = await find('salary', v.orgId, { employee: data.employee, effectiveFrom: data.effectiveFrom }, { limit: 1 });
  return same ? update('salary', same.id, data) : create('salary', v.orgId, data);
}

/** Works out every payslip of a month. Nothing is saved. */
async function compute(orgId, month) {
  const [from, to] = [`${month}-01`, lastDay(month)];
  const pop = { employee: { fields: ['id'] } };
  const fy = P.fyStart(month);
  const [settings, holidays, people, salaryRows, leaves, attendance, adjustments, expenses, slips] = await Promise.all([
    getSettings(orgId), find('holiday', orgId),
    find('employee', orgId, { $and: [{ $or: [{ joinedOn: { $null: true } }, { joinedOn: { $lte: to } }] }, { $or: [{ exitOn: { $null: true } }, { exitOn: { $gte: from } }] }] }, { populate: { shift: true }, sort: { firstName: 'asc' } }),
    find('salary', orgId, {}, { populate: pop }),
    find('leave-request', orgId, { status: 'approved', fromDate: { $lte: to }, toDate: { $gte: from } }, { populate: { ...pop, leaveType: { fields: ['paid'] } } }),
    find('attendance', orgId, { date: { $gte: from, $lte: to } }, { populate: pop }),
    find('pay-adjustment', orgId, {}, { populate: pop }),
    find('expense', orgId, { status: 'approved', payslip: { id: { $null: true } } }, { populate: pop }),
    find('payslip', orgId, { month: { $gte: fy, $lt: month }, run: { status: { $in: ['approved', 'paid'] } } }, { populate: pop }),
  ]);
  const [sal, lv, att, adj, exp, past] = [salaryRows, leaves, attendance, adjustments, expenses, slips].map(byEmployee);
  const checks = [];
  const out = [];
  const banks = new Map();
  for (const e of people) {
    if (e.status === 'exited' && !e.exitOn) continue;
    const add = (level, message) => checks.push({ level, message, employee: mini(e) });
    const mySalaries = (sal.get(e.id) || []).filter((s) => s.effectiveFrom <= to);
    if (!mySalaries.length) { add('warning', 'No salary set, so this person is not in the run'); continue; }
    const cal = calendarFor(settings, holidays, e);
    const start = e.joinedOn && e.joinedOn > from ? e.joinedOn : from;
    const end = e.exitOn && e.exitOn < to ? e.exitOn : to;
    const mine = lv.get(e.id) || [];
    let lopDays = mine.filter((l) => l.leaveType && !l.leaveType.paid).reduce((s, l) => s + T.requestDays(l, cal, start, end), 0);
    const seen = new Map((att.get(e.id) || []).map((a) => [a.date, a]));
    const onLeave = (d) => mine.find((l) => l.fromDate <= d && l.toDate >= d);
    const now = T.localDay();
    const missing = T.workingDays({ ...cal, from: start, to: end }).filter((d) => d <= now && !onLeave(d) && (!seen.has(d) || seen.get(d).status === 'absent')).length;
    if (settings.payroll.attendanceBased) lopDays += missing;
    else if (missing >= 3) add('info', `${missing} working days have no attendance and no leave (paid in full)`);
    const before = past.get(e.id) || [];
    const prior = e.priorFy === fy ? { gross: Number(e.priorGross) || 0, tds: Number(e.priorTds) || 0 } : null;
    const slip = P.computePayslip({
      month, rates: settings.payroll, employee: e, salaries: mySalaries, lopDays,
      adjustments: (adj.get(e.id) || []).filter((a) => P.adjustmentApplies(a, month)),
      expenses: exp.get(e.id) || [],
      ytd: before.reduce((s, x) => ({ gross: s.gross + Number(x.gross), tds: s.tds + Number(x.tds) }), prior || { gross: 0, tds: 0 }),
    });
    slip.breakdown.expenseIds = (exp.get(e.id) || []).map((x) => x.id);
    if (slip.netPay < 0) add('error', 'Deductions are higher than the pay. Reduce an adjustment.');
    if (!e.secureHints?.bankAccount || !e.secureHints?.bankIfsc) add('warning', 'Bank details are missing, so this person is not in the bank file');
    // Earlier months of the year that were paid elsewhere raise the tax of the rest. Only said when it can matter.
    const first = e.joinedOn && e.joinedOn.slice(0, 7) > fy ? e.joinedOn.slice(0, 7) : fy;
    const unpaid = P.monthsBetween(first, month) - before.length;
    if (settings.payroll.tdsEnabled && !prior && unpaid > 0 && P.annualTax(slip.gross * (unpaid + P.fyMonthsLeft(month)) + before.reduce((s, x) => s + Number(x.gross), 0), e.taxRegime, Number(e.declaredDeductions) || 0) > 0) {
      add('warning', `${unpaid} earlier ${unpaid === 1 ? 'month' : 'months'} of this tax year were not paid here, so income tax is probably too low. Add the salary and tax paid before on the employee record.`);
    }
    if (!e.secureHints?.pan && slip.tds > 0) add('warning', 'PAN is missing. Without one, tax must be withheld at a higher rate.');
    if (settings.payroll.attendanceBased && missing > 0) add('info', `${missing} days unpaid because there is no attendance or leave`);
    const prev = before.sort((a, b) => a.month.localeCompare(b.month)).pop();
    if (prev && Number(prev.gross) > 0) {
      const change = Math.round(((slip.gross - Number(prev.gross)) / Number(prev.gross)) * 100);
      if (Math.abs(change) > 20) add('warning', `Gross pay is ${Math.abs(change)}% ${change > 0 ? 'higher' : 'lower'} than in ${prev.month}`);
    }
    if (e.secureHints?.bankAccount) {
      try { const no = S.decrypt(e.secure).bankAccount; if (banks.has(no)) add('warning', `Same bank account as ${banks.get(no)}`); else banks.set(no, personName(e)); } catch (_) { add('warning', 'Bank details cannot be read with the current server key'); }
    }
    out.push({ employee: e, slip });
  }
  const { totals, journal } = P.summarizeRun(out.map((x) => x.slip));
  return { slips: out, totals, journal, checks };
}

async function fill(orgId, run) {
  const r = await compute(orgId, run.month);
  if (!r.slips.length) throw fail(422, 'Nobody has a salary for this month yet. Set salaries first.', 'NO_SALARIES', { checks: r.checks });
  await strapi.db.transaction(async () => {
    for (const p of await find('payslip', orgId, { run: run.id }, { fields: ['id'] })) await remove('payslip', p.id);
    for (const { employee, slip } of r.slips) await create('payslip', orgId, { ...slip, run: run.id, employee: employee.id });
    await update('payroll-run', run.id, { totals: r.totals, checks: r.checks, journal: r.journal });
  });
}

const runs = (v) => find('payroll-run', v.orgId, {}, { sort: { month: 'desc' }, fields: ['id', 'month', 'status', 'totals', 'checks', 'approvedAt', 'paidAt'] });
async function getRun(v, id) {
  const run = await one('payroll-run', v.orgId, id, { approvedBy: { fields: ['id', 'firstName', 'lastName', 'username'] } }, 'Payroll run');
  const slips = await find('payslip', v.orgId, { run: run.id }, { populate: { employee: EMP_MINI } });
  return { ...run, approvedBy: run.approvedBy ? personName(run.approvedBy) : null, payslips: slips.map((s) => ({ ...s, employee: mini(s.employee) })).sort((a, b) => String(a.employee?.name).localeCompare(String(b.employee?.name))) };
}
const creating = new Set();
async function createRun(v, input) {
  const month = C.month()(input.month, 'month');
  if (month > T.localDay().slice(0, 7)) throw bad('That month has not started yet', 'month');
  if (creating.has(v.orgId)) throw fail(409, 'A run is already being prepared', 'BUSY');
  creating.add(v.orgId);
  let run;
  try {
    if ((await find('payroll-run', v.orgId, { month }, { limit: 1 })).length) throw fail(409, `There is already a run for ${month}`, 'RUN_EXISTS');
    // Tax for the year is worked out from the months before, so an earlier month cannot be added later.
    if ((await find('payroll-run', v.orgId, { month: { $gt: month }, status: { $in: ['approved', 'paid'] } }, { limit: 1 })).length) throw fail(409, 'A later month is already approved', 'LATER_RUN');
    run = await create('payroll-run', v.orgId, { month, status: 'draft' });
    try { await fill(v.orgId, run); } catch (e) { await remove('payroll-run', run.id); throw e; }
  } finally {
    creating.delete(v.orgId);
  }
  return getRun(v, run.id);
}
async function draft(v, id) {
  const run = await one('payroll-run', v.orgId, id, {}, 'Payroll run');
  if (run.status !== 'draft') throw fail(409, 'This run is approved and can no longer change', 'RUN_CLOSED');
  return run;
}
async function recalculate(v, id) { await fill(v.orgId, await draft(v, id)); return getRun(v, id); }
async function deleteRun(v, id) {
  const run = await draft(v, id);
  for (const p of await find('payslip', v.orgId, { run: run.id }, { fields: ['id'] })) await remove('payslip', p.id);
  await remove('payroll-run', run.id);
  return { deleted: true };
}

/** Approving freezes the numbers, claims the expenses in the run and shows the payslips to the team. */
async function approve(v, id) {
  const run = await draft(v, id);
  const errors = (run.checks || []).filter((c) => c.level === 'error');
  if (errors.length) throw fail(422, `Fix ${errors.length} ${errors.length === 1 ? 'problem' : 'problems'} first`, 'HAS_ERRORS', { errors });
  const [open] = await find('payroll-run', v.orgId, { status: 'draft', month: { $lt: run.month } }, { limit: 1 });
  if (open) throw fail(409, `Approve or delete the draft for ${open.month} first`, 'EARLIER_DRAFT');
  const slips = await find('payslip', v.orgId, { run: run.id }, { populate: { employee: { populate: { user: { fields: ['id'] } } } } });
  const fresh = await compute(v.orgId, run.month);
  if (JSON.stringify(fresh.totals) !== JSON.stringify(run.totals)) throw fail(409, 'Something changed since this run was prepared. Recalculate, check it again, then approve.', 'STALE_RUN');
  await strapi.db.transaction(async () => {
    const { count } = await strapi.db.query(uid('payroll-run')).updateMany({ where: { id: run.id, status: 'draft' }, data: { status: 'approved', approvedAt: new Date() } });
    if (!count) throw fail(409, 'This run is already approved', 'RUN_CLOSED');
    await update('payroll-run', run.id, { approvedBy: v.userId });
    for (const s of slips) for (const x of s.breakdown?.expenseIds || []) await update('expense', x, { payslip: s.id });
  });
  await notify(v.orgId, slips.map((s) => relId(s.employee?.user)), { type: 'success', title: 'Payslip ready', message: `Your payslip for ${new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${run.month}-01`))} is ready`, href: '/payslips' });
  return getRun(v, id);
}
async function markPaid(v, id) {
  const run = await one('payroll-run', v.orgId, id, {}, 'Payroll run');
  if (run.status !== 'approved') throw fail(409, run.status === 'paid' ? 'This run is already paid' : 'Approve the run first', 'NOT_APPROVED');
  await strapi.db.transaction(async () => {
    await update('payroll-run', run.id, { status: 'paid', paidAt: new Date() });
    for (const x of await find('expense', v.orgId, { payslip: { run: run.id } }, { fields: ['id'] })) await update('expense', x.id, { status: 'paid' });
  });
  return getRun(v, id);
}

/** CSV cell. A leading = + - @ would run as a formula in Excel. */
const cell = (x) => { let s = String(x ?? ''); if (typeof x !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (rows) => rows.map((r) => r.map(cell).join(',')).join('\r\n');

async function exportRun(v, id, kind) {
  const run = await getRun(v, id);
  if (kind === 'register') {
    const st = (s, k) => s.breakdown?.statutory?.[k] || 0;
    return { filename: `payroll-${run.month}.csv`, csv: csv([['Code', 'Name', 'Paid days', 'Gross', 'PF', 'ESI', 'Professional tax', 'TDS', 'Other deductions', 'Reimbursements', 'Net pay', 'Employer PF', 'Employer ESI'], ...run.payslips.map((s) => [s.employee?.code, s.employee?.name, s.breakdown?.paidDays, Number(s.gross), st(s, 'pf'), st(s, 'esi'), st(s, 'pt'), st(s, 'tds'), st(s, 'other'), Number(s.reimbursements), Number(s.netPay), s.breakdown?.employer?.pf || 0, s.breakdown?.employer?.esi || 0])]) };
  }
  if (kind === 'journal') return { filename: `journal-${run.month}.csv`, csv: csv([['Date', 'Account', 'Debit', 'Credit'], ...(run.journal || []).map((l) => [lastDay(run.month), l.account, l.debit || '', l.credit || ''])]) };
  if (run.status === 'draft') throw fail(409, 'Approve the run first', 'NOT_APPROVED');
  const people = new Map((await find('employee', v.orgId)).map((e) => [e.id, e]));
  const rows = [];
  let skipped = 0;
  for (const s of run.payslips) {
    const b = s.employee ? S.decrypt(people.get(s.employee.id)?.secure) : {};
    if (!b.bankAccount || !b.bankIfsc || Number(s.netPay) <= 0) { skipped += 1; continue; }
    // Kept as text so a spreadsheet does not round a long account number.
    rows.push([s.employee.name, `'${b.bankAccount}`, b.bankIfsc, Number(s.netPay), `SALARY ${run.month} ${s.employee.code || ''}`.trim()]);
  }
  const { logAccountsActivity } = require('../crm-activity-log');
  await logAccountsActivity(strapi, { organizationId: v.orgId, actorUserId: v.userId, action: 'update', subjectType: 'payroll_run', subjectId: run.id, summary: `Downloaded the bank file for ${run.month}`, meta: { module: 'people' } });
  return { filename: `bank-${run.month}.csv`, csv: csv([['Beneficiary name', 'Account number', 'IFSC', 'Amount', 'Remarks'], ...rows]), skipped };
}

const VISIBLE = { run: { status: { $in: ['approved', 'paid'] } } };
async function payslips(v, employeeId) {
  const id = Number(employeeId || v.employeeId);
  if (!id) return [];
  if (!v.isHr && id !== v.employeeId) throw forbidden();
  return find('payslip', v.orgId, { employee: id, ...VISIBLE }, { sort: { month: 'desc' }, fields: ['id', 'month', 'gross', 'deductions', 'reimbursements', 'netPay'], populate: { run: { fields: ['status', 'paidAt'] } } });
}
async function payslip(v, id) {
  const s = await one('payslip', v.orgId, id, { employee: { populate: { department: { fields: ['name'] } } }, run: { fields: ['status', 'paidAt'] } }, 'Payslip');
  const own = relId(s.employee) === v.employeeId;
  if (!v.isHr && !(own && s.run?.status !== 'draft')) throw fail(404, 'Payslip not found');
  const e = s.employee;
  return { ...s, organizationName: v.orgName, employee: { ...mini(e), department: e.department?.name || null, joinedOn: e.joinedOn, ids: e.secureHints || {} } };
}

module.exports = { salaries, salaryHistory, previewSalary, setSalary, compute, runs, getRun, createRun, recalculate, deleteRun, approve, markPaid, exportRun, payslips, payslip, currentSalary, csv };
