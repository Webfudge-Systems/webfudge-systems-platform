'use strict';

/** Fudge People (SaaS only). Auth via the global jwt-auth middleware, app access via app-access ('people'); areas and plan gates are checked in the controller. */
const C = 'api::people.people';
const r = (method, path, handler) => ({ method, path: `/people${path}`, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

/** Path → record kind. Lists with the same four routes each. */
const LISTS = { assets: 'asset', policies: 'policy', letters: 'letter', shifts: 'shift', holidays: 'holiday', 'leave-types': 'leave-type', expenses: 'expense', tickets: 'ticket', kudos: 'kudos', reviews: 'review', documents: 'document', adjustments: 'pay-adjustment' };

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/me', 'me'),
    r('GET', '/overview', 'overview'),
    r('GET', '/signals', 'signals'),
    r('GET', '/approvals', 'approvals'),
    r('POST', '/approvals/decide', 'decide'),
    r('GET', '/settings', 'settingsGet'),
    r('PUT', '/settings', 'settingsSave'),
    // employees
    r('GET', '/employees', 'employees'),
    r('POST', '/employees', 'employeeCreate'),
    r('GET', '/import', 'importList'),
    r('POST', '/import', 'importTeam'),
    r('GET', '/employees/:id', 'employee'),
    r('PUT', '/employees/:id', 'employeeUpdate'),
    r('DELETE', '/employees/:id', 'employeeDelete'),
    r('POST', '/employees/:id/reveal', 'employeeReveal'),
    r('POST', '/employees/:id/invite', 'employeeInvite'),
    r('GET', '/employees/:id/work', 'employeeWork'),
    r('GET', '/employees/:id/salaries', 'salaryHistory'),
    r('POST', '/employees/:id/exit', 'exitStart'),
    r('POST', '/employees/:id/exit/complete', 'exitComplete'),
    r('GET', '/checklists', 'checklistList'),
    r('POST', '/checklists/:id/toggle', 'checklistToggle'),
    // time
    r('GET', '/attendance', 'register'),
    r('POST', '/attendance/check-in', 'checkIn'),
    r('POST', '/attendance/check-out', 'checkOut'),
    r('POST', '/attendance/mark', 'mark'),
    r('GET', '/attendance/requests', 'attendanceRequests'),
    r('POST', '/attendance/requests', 'attendanceRequest'),
    r('GET', '/leave', 'leaveList'),
    r('POST', '/leave', 'leaveCreate'),
    r('GET', '/leave/balances', 'leaveBalances'),
    r('GET', '/leave/calendar', 'leaveCalendar'),
    r('POST', '/leave/:id/cancel', 'leaveCancel'),
    // payroll
    r('GET', '/salaries', 'salaries'),
    r('POST', '/salaries', 'salarySet'),
    r('POST', '/salaries/preview', 'salaryPreview'),
    r('GET', '/runs', 'runs'),
    r('POST', '/runs', 'runCreate'),
    r('GET', '/runs/:id', 'run'),
    r('DELETE', '/runs/:id', 'runDelete'),
    r('POST', '/runs/:id/recalculate', 'runRecalculate'),
    r('POST', '/runs/:id/approve', 'runApprove'),
    r('POST', '/runs/:id/paid', 'runPaid'),
    r('GET', '/runs/:id/export/:kind', 'runExport'),
    r('GET', '/payslips', 'payslips'),
    r('GET', '/payslips/:id', 'payslip'),
    // actions on lists
    r('POST', '/policies/:id/acknowledge', 'policyAck'),
    r('POST', '/tickets/:id/reply', 'ticketReply'),
    r('POST', '/reviews/:id/write', 'reviewWrite'),
    r('POST', '/letters/draft', 'letterDraft'),
    ...Object.entries(LISTS).flatMap(([path, kind]) => [
      r('GET', `/${path}`, `${kind}List`),
      r('POST', `/${path}`, `${kind}Create`),
      r('PUT', `/${path}/:id`, `${kind}Update`),
      r('DELETE', `/${path}/:id`, `${kind}Delete`),
    ]),
  ],
};
