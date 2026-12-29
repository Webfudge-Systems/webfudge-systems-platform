'use strict';

const { canAccess, buildProjectListFiltersForUser } = require('../../../rbac');
const { MAX_ROWS, clampLimit, tally, userLabel } = require('./common');

const PROJECT_UID = 'api::project.project';
const TASK_UID = 'api::task.task';
const DONE = ['COMPLETED', 'CANCELLED'];

const canProjects = (ctx) => canAccess(ctx, 'pm', 'projects', 'read');
const canMyTasks = (ctx) => canAccess(ctx, 'pm', 'my_tasks', 'read') || canAccess(ctx, 'pm', 'tasks', 'read');

module.exports = [
  {
    key: 'work.projects_status',
    app: 'pm',
    allowed: canProjects,
    description: 'Projects you can see with status, dates, client and task progress (done / total / overdue). Filter by status, project name or client name.',
    input: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: 100, description: 'Part of the project name.' },
        client: { type: 'string', maxLength: 100, description: 'Part of the client company name.' },
        status: { type: 'string', maxLength: 40 },
        limit: { type: 'integer', minimum: 1, maximum: 25 },
      },
      additionalProperties: false,
    },
    async run(tc, input) {
      const base = buildProjectListFiltersForUser(tc.ctx, tc.orgId, tc.user.id);
      const and = [base];
      if (input.status) and.push({ status: { $eqi: input.status } });
      if (input.query) and.push({ name: { $containsi: input.query } });
      if (input.client) and.push({ clientAccount: { companyName: { $containsi: input.client } } });
      const filters = { $and: and };
      const [rows, total, statusRows] = await Promise.all([
        tc.strapi.entityService.findMany(PROJECT_UID, {
          filters,
          fields: ['name', 'status', 'startDate', 'endDate'],
          populate: { clientAccount: { fields: ['companyName'] } },
          sort: 'updatedAt:desc',
          limit: clampLimit(input.limit),
        }),
        tc.strapi.entityService.count(PROJECT_UID, { filters }),
        tc.strapi.entityService.findMany(PROJECT_UID, { filters: { $and: [base] }, fields: ['status'], limit: 2000 }),
      ]);
      const ids = rows.map((r) => r.id);
      const tasks = ids.length
        ? await tc.strapi.entityService.findMany(TASK_UID, {
            filters: { organization: tc.orgId, projects: { id: { $in: ids } } },
            fields: ['status', 'scheduledDate'],
            populate: { projects: { fields: ['id'] } },
            limit: MAX_ROWS,
          })
        : [];
      const now = Date.now();
      const progress = new Map(ids.map((id) => [id, { total: 0, done: 0, overdue: 0 }]));
      for (const t of tasks) {
        for (const p of t.projects || []) {
          const b = progress.get(p.id);
          if (!b) continue;
          b.total += 1;
          if (DONE.includes(t.status)) b.done += 1;
          else if (t.scheduledDate && new Date(t.scheduledDate).getTime() < now) b.overdue += 1;
        }
      }
      return {
        totalMatching: total,
        byStatus: tally(statusRows, (r) => r.status),
        projects: rows.map((r) => ({ id: r.id, name: r.name, status: r.status || null, client: r.clientAccount?.companyName || null, startDate: r.startDate || null, endDate: r.endDate || null, tasks: progress.get(r.id) })),
        count: rows.length,
        truncated: total > rows.length,
      };
    },
  },
  {
    key: 'work.my_tasks',
    app: 'pm',
    allowed: canMyTasks,
    description: 'Your own tasks: open ones by default, with due date, priority and project. Shows what is overdue or due soon.',
    input: {
      type: 'object',
      properties: {
        include: { type: 'string', enum: ['open', 'all'], description: 'open (default) leaves out completed and cancelled tasks.' },
        limit: { type: 'integer', minimum: 1, maximum: 25 },
      },
      additionalProperties: false,
    },
    async run(tc, input) {
      const filters = { organization: tc.orgId, assignee: { id: tc.user.id } };
      if (input.include !== 'all') filters.status = { $notIn: DONE };
      const rows = await tc.strapi.entityService.findMany(TASK_UID, {
        filters,
        fields: ['name', 'status', 'priority', 'scheduledDate'],
        populate: { projects: { fields: ['name'] }, assignee: { fields: ['id'] } },
        sort: 'scheduledDate:asc',
        limit: MAX_ROWS,
      });
      const mine = rows.filter((r) => r.assignee?.id === tc.user.id); // defence in depth: never trust the relation filter alone
      const now = Date.now();
      const soon = now + 7 * 24 * 60 * 60 * 1000;
      const open = (r) => !DONE.includes(r.status);
      const due = (r) => (r.scheduledDate ? new Date(r.scheduledDate).getTime() : null);
      const limit = clampLimit(input.limit);
      return {
        openCount: mine.filter(open).length,
        overdueCount: mine.filter((r) => open(r) && due(r) !== null && due(r) < now).length,
        dueWithin7DaysCount: mine.filter((r) => open(r) && due(r) !== null && due(r) >= now && due(r) <= soon).length,
        tasks: mine.slice(0, limit).map((r) => ({ id: r.id, name: r.name, status: r.status, priority: r.priority || null, due: r.scheduledDate || null, project: (r.projects || []).map((p) => p.name).join(', ') || null })),
        count: Math.min(limit, mine.length),
        truncated: mine.length > limit,
      };
    },
  },
];
