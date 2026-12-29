'use strict';

/**
 * Fudge People API (SaaS only). The session org and user come from jwt-auth; app-access ('people') has
 * already answered APP_NOT_SUBSCRIBED / APP_LOCKED / APP_READ_ONLY. `guarded(area, fn)` checks the area from
 * utils/people/access.js; who may see which person is decided in the services.
 */
const cache = require('../../../utils/cache');
const { isSaas } = require('../../../utils/platform');
const { requireFeature } = require('../../../utils/saas-plans');
const { resolveViewer } = require('../../../utils/people/access');
const { personName, getSettings, saveSettings } = require('../../../utils/people/core');
const E = require('../../../utils/people/employees');
const A = require('../../../utils/people/attendance');
const P = require('../../../utils/people/payroll');
const R = require('../../../utils/people/records');
const I = require('../../../utils/people/insights');
const { PT_STATES } = require('../../../utils/people/pay');
const S = require('../../../utils/people/secure');

const NAMES = { 400: 'BadRequestError', 402: 'PlanLimitError', 403: 'ForbiddenError', 404: 'NotFoundError', 409: 'ConflictError', 422: 'UnprocessableEntityError', 503: 'ServiceUnavailableError' };

const guarded = (area, fn, { status = 200, feature } = {}) => async (ctx) => {
  if (!isSaas()) return ctx.notFound('Not available');
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
  if (!ctx.state.orgId) return ctx.forbidden('No active organization');
  const v = await resolveViewer(strapi, ctx);
  v.userName = personName(ctx.state.user);
  if (!v.can(area)) return ctx.forbidden('Your role does not allow this');
  if (feature && !(await requireFeature(ctx, strapi, feature))) return undefined;
  try {
    const out = await fn(v, { id: ctx.params.id, query: ctx.query, input: ctx.request?.body?.data || ctx.request?.body || {}, params: ctx.params });
    ctx.status = status;
    ctx.body = { data: out ?? null };
    // Capacity and profitability in Work read leave and salaries, and those responses are cached.
    if (ctx.method !== 'GET') cache.invalidateOrg(v.orgId).catch(() => {});
  } catch (e) {
    if (!e.status) throw e;
    ctx.status = e.status;
    ctx.body = { data: null, error: { status: e.status, name: NAMES[e.status] || 'Error', message: e.message, details: { code: e.code, ...(e.details || {}) } } };
  }
  return undefined;
};
const PAY = { feature: 'people.payroll' };
const NEW_PAY = { ...PAY, status: 201 };

const controller = {
  me: guarded('self', (v) => I.me(v)),
  overview: guarded('self', (v) => I.overview(v)),
  signals: guarded('team', (v) => I.signals(v), { feature: 'people.signals' }),
  approvals: guarded('self', (v) => R.approvals(v)),
  decide: guarded('approvals', (v, { input }) => R.decide(v, input)),

  settingsGet: guarded('settings', async (v) => ({ ...(await getSettings(v.orgId)), ptStates: Object.entries(PT_STATES).map(([value, s]) => ({ value, label: s.label })), encryptionReady: S.isConfigured() })),
  settingsSave: guarded('settings', (v, { input }) => saveSettings(v.orgId, input)),

  employees: guarded('directory', (v, { query }) => E.list(v, query)),
  employee: guarded('directory', (v, { id }) => E.get(v, id)),
  employeeCreate: guarded('hr', (v, { input }) => E.save(v, null, input), { status: 201 }),
  employeeUpdate: guarded('self', (v, { id, input }) => E.save(v, id, input)),
  employeeDelete: guarded('access', (v, { id }) => E.destroy(v, id)),
  employeeReveal: guarded('self', (v, { id }) => E.reveal(v, id)),
  employeeInvite: guarded('hr', (v, { id }) => E.invite(v, id)),
  employeeWork: guarded('self', (v, { id }) => E.workSummary(v, id)),
  exitStart: guarded('hr', (v, { id, input }) => E.startExit(v, id, input)),
  exitComplete: guarded('access', (v, { id, input }) => E.completeExit(v, id, input)),
  importList: guarded('hr', (v) => E.teamToImport(v.orgId)),
  importTeam: guarded('hr', (v, { input }) => E.importTeam(v, input.userIds)),

  register: guarded('self', (v, { query }) => A.register(v, query)),
  checkIn: guarded('self', (v, { input }) => A.checkIn(v, input)),
  checkOut: guarded('self', (v, { input }) => A.checkOut(v, input)),
  mark: guarded('hr', (v, { input }) => A.mark(v, input)),
  attendanceRequests: guarded('self', (v, { query }) => A.requests(v, query)),
  attendanceRequest: guarded('self', (v, { input }) => A.requestDay(v, input), { status: 201 }),

  leaveList: guarded('self', (v, { query }) => A.leaveList(v, query)),
  leaveBalances: guarded('self', (v, { query }) => A.balancesFor(v, query.employee)),
  leaveCalendar: guarded('directory', (v, { query }) => A.calendar(v, query)),
  leaveCreate: guarded('self', (v, { input }) => A.requestLeave(v, input), { status: 201 }),
  leaveCancel: guarded('self', (v, { id }) => A.cancelLeave(v, id)),

  salaries: guarded('payroll', (v) => P.salaries(v), PAY),
  salaryHistory: guarded('self', (v, { id }) => P.salaryHistory(v, id)),
  salaryPreview: guarded('payroll', (v, { input }) => P.previewSalary(v, input), PAY),
  salarySet: guarded('payroll', (v, { input }) => P.setSalary(v, input), NEW_PAY),
  runs: guarded('payroll', (v) => P.runs(v), PAY),
  run: guarded('payroll', (v, { id }) => P.getRun(v, id), PAY),
  runCreate: guarded('payroll', (v, { input }) => P.createRun(v, input), NEW_PAY),
  runRecalculate: guarded('payroll', (v, { id }) => P.recalculate(v, id), PAY),
  runApprove: guarded('payroll', (v, { id }) => P.approve(v, id), PAY),
  runPaid: guarded('payroll', (v, { id }) => P.markPaid(v, id), PAY),
  runDelete: guarded('payroll', (v, { id }) => P.deleteRun(v, id), PAY),
  runExport: guarded('payroll', (v, { id, params }) => P.exportRun(v, id, params.kind), PAY),
  payslips: guarded('self', (v, { query }) => P.payslips(v, query.employee)),
  payslip: guarded('self', (v, { id }) => P.payslip(v, id)),

  policyAck: guarded('self', (v, { id }) => R.acknowledge(v, id)),
  ticketReply: guarded('self', (v, { id, input }) => R.replyTicket(v, id, input)),
  reviewWrite: guarded('self', (v, { id, input }) => R.writeReview(v, id, input)),
  checklistToggle: guarded('hr', (v, { id, input }) => R.toggleItem(v, id, input)),
  letterDraft: guarded('hr', (v, { input }) => R.letterDraft(v, input)),
};

for (const kind of Object.keys(R.KINDS)) {
  const opts = kind === 'pay-adjustment' ? PAY : {};
  controller[`${kind}List`] = guarded('self', (v, { query }) => R.list(kind, v, query), opts);
  controller[`${kind}Create`] = guarded('self', (v, { input }) => R.save(kind, v, null, input), { ...opts, status: 201 });
  controller[`${kind}Update`] = guarded('self', (v, { id, input }) => R.save(kind, v, id, input), opts);
  controller[`${kind}Delete`] = guarded('self', (v, { id }) => R.destroy(kind, v, id), opts);
}

module.exports = controller;
