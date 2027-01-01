'use strict';

/**
 * GET /work-reports?from=YYYY-MM-DD&to=YYYY-MM-DD&clientAccountId=&projectId=   (range=max for everything there is)
 * Needs PM analytics read, like the Work "Portfolio" page. Covers the projects the user may see. Managers get
 * everyone's hours and a table per person; others get their own hours only, the same rule as timesheets.
 */

const { requireModuleAccess, canAccess, isPmOrgAdminRole, isPmOrgManagerRole } = require('../../../utils/rbac');
const { buildProjectVisibilityFilters } = require('../../../utils/workspaces');
const { buildWorkReport } = require('../../../utils/work-report');

const PROJECT_UID = 'api::project.project';
const TASK_UID = 'api::task.task';
const ENTRY_UID = 'api::timesheet.time-entry';
const USER_FIELDS = { fields: ['id', 'username', 'firstName', 'lastName', 'email'] };
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

module.exports = {
  async overview(ctx) {
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    const orgId = ctx.state.orgId;
    if (!orgId) return ctx.forbidden('No active organization');
    const denied = requireModuleAccess(ctx, 'pm', 'analytics', 'read');
    if (denied) return denied;

    const q = ctx.query || {};
    const today = new Date().toISOString().slice(0, 10);
    const to = isDay(q.to) ? q.to : today;
    const from = q.range === 'max' ? null : isDay(q.from) ? q.from : addDays(to, -29);
    if (from && from > to) return ctx.badRequest('"from" must be before "to"');
    const manager = isPmOrgAdminRole(ctx) || isPmOrgManagerRole(ctx) || canAccess(ctx, 'pm', 'projects', 'manage');

    const visible = await strapi.entityService.findMany(PROJECT_UID, {
      filters: await buildProjectVisibilityFilters(strapi, ctx, orgId, ctx.state.user.id),
      fields: ['id', 'name', 'slug'],
      populate: { clientAccount: { fields: ['id', 'companyName'] } },
      sort: [{ name: 'asc' }],
      limit: 1000,
    });
    const client = parseInt(q.clientAccountId, 10) || null;
    const project = parseInt(q.projectId, 10) || null;
    const projects = visible.filter((p) => (!client || p.clientAccount?.id === client) && (!project || p.id === project));
    const ids = projects.map((p) => p.id);
    const inProjects = { id: { $in: ids.length ? ids : [-1] } };

    const [tasks, entries] = await Promise.all([
      strapi.entityService.findMany(TASK_UID, {
        filters: { organization: orgId, projects: inProjects },
        fields: ['id', 'name', 'status', 'scheduledDate', 'startDate', 'completedAt', 'createdAt', 'updatedAt'],
        populate: { projects: { fields: ['id'] }, assignee: USER_FIELDS },
        limit: 20000,
      }),
      strapi.entityService.findMany(ENTRY_UID, {
        filters: {
          organization: orgId,
          ...(manager ? {} : { user: { id: ctx.state.user.id } }),
          // Unfiltered, time logged without a project still counts.
          ...(client || project ? { project: inProjects } : { $or: [{ project: inProjects }, { project: { id: { $null: true } } }] }),
        },
        fields: ['date', 'hours', 'billable'],
        populate: { project: { fields: ['id'] }, user: USER_FIELDS },
        limit: 50000,
      }),
    ]);

    const clients = [...new Map(visible.filter((p) => p.clientAccount).map((p) => [p.clientAccount.id, { id: p.clientAccount.id, name: p.clientAccount.companyName }])).values()].sort((a, b) => a.name.localeCompare(b.name));
    ctx.set('Cache-Control', 'no-store');
    return {
      data: buildWorkReport({ projects, tasks, entries, from, to, today, people: manager }),
      meta: { manager, clients, projects: visible.map((p) => ({ id: p.id, name: p.name, clientId: p.clientAccount?.id || null })) },
    };
  },
};
