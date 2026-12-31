'use strict';

/** Work: start a project with its first tasks, add several tasks, change a task. */

const { AiError } = require('@webfudge/ai');
const { isPmOrgMemberRole, buildProjectListFiltersForUser } = require('../../../../rbac');
const { runController } = require('../../run-controller');
const { hasWrite, appIsFull, orgRecord, invalid, relId, sameInstant } = require('./common');
const { removeCreated, assertUndoWindow, teammate, nameOf, sentence, rows } = require('./edit-tool');

const TASK = 'api::task.task';
const PROJECT = 'api::project.project';
const CLIENT = 'api::client-account.client-account';
const STATUSES = ['SCHEDULED', 'IN_PROGRESS', 'INTERNAL_REVIEW', 'ON_HOLD', 'COMPLETED', 'CANCELLED'];
const PRIORITIES = ['low', 'medium', 'high'];
const MAX_TASKS = 30;
const date = { type: 'string', format: 'date', description: 'YYYY-MM-DD' };

const TASK_ITEM = { type: 'object', required: true, properties: { name: { type: 'string', required: true, maxLength: 200 }, description: { type: 'string', maxLength: 1000 }, dueDate: date, priority: { type: 'string', enum: PRIORITIES, default: 'medium' }, assigneeUserId: { type: 'integer', min: 1, description: 'Teammate user id. Empty means the user' }, estimatedHours: { type: 'number', min: 0, max: 1000 } } };

const dueIso = (d) => (d ? new Date(`${d}T00:00:00.000Z`).toISOString() : undefined);

/** Names behind the assignee ids, checked once each. Members plan their own work only, like in the app. */
async function people(strapi, orgId, actor, ids) {
  const out = new Map();
  for (const id of new Set(ids.filter((x) => x && x !== actor.id))) {
    if (isPmOrgMemberRole(actor.ctx)) throw new AiError('Only managers can give tasks to other people.', { code: 'AI_ACTION_FORBIDDEN', status: 403 });
    out.set(id, nameOf(await teammate(strapi, orgId, id)));
  }
  return out;
}

const taskRows = (tasks, names) => [
  ...tasks.slice(0, 10).map((t, i) => ({ label: `${i + 1}. ${t.name}`, value: [names.get(t.assigneeUserId) || 'You', t.dueDate].filter(Boolean).join(', ') })),
  ...(tasks.length > 10 ? [{ label: 'And more', value: `${tasks.length - 10} others` }] : []),
];

async function makeTasks(strapi, { orgId, userId, projectId }, tasks) {
  const made = [];
  for (const { assigneeUserId, dueDate, ...rest } of tasks) {
    const row = await strapi.entityService.create(TASK, { data: { ...rest, organization: orgId, assignee: assigneeUserId || userId, assigner: userId, status: 'SCHEDULED', assignmentApprovalStatus: 'not_required', completedAt: null, ...(dueDate && { scheduledDate: dueIso(dueDate) }), ...(projectId && { projects: { set: [projectId] } }) } });
    made.push({ id: row.id, updatedAt: (await strapi.entityService.findOne(TASK, row.id)).updatedAt });
  }
  return made;
}

async function visibleProject(strapi, actor, orgId, projectId) {
  const [row] = await strapi.entityService.findMany(PROJECT, { filters: { $and: [buildProjectListFiltersForUser(actor.ctx, orgId, actor.id), { id: Number(projectId) }] }, fields: ['name', 'slug'], limit: 1 });
  if (!row) throw invalid('That project was not found, or you do not have access to it.', { field: 'projectId' });
  return row;
}

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'project';
const projectUrl = (p) => `/projects/${p.slug || p.id}`;

const createProject = (strapi) => ({
  key: 'work.create_project', action: 'work.project.create', app: 'pm', label: 'create a project', permission: { app: 'pm', module: 'projects', access: 'write' },
  description: `Propose a new project, with up to ${MAX_TASKS} first tasks. Use it for any plan the user wants tracked: a client job, a launch, a hiring plan. The user confirms on one card.`,
  schema: { properties: { name: { type: 'string', required: true, maxLength: 200 }, description: { type: 'string', maxLength: 2000 }, startDate: date, endDate: date, clientId: { type: 'integer', min: 1, description: 'Client account id' }, tasks: { type: 'array', maxItems: MAX_TASKS, items: TASK_ITEM } } },
  canWrite: async (actor, _i, orgId) => hasWrite(actor, 'pm', 'projects') && !isPmOrgMemberRole(actor.ctx) && (await appIsFull(strapi, orgId, 'pm')),
  async preview(input, { orgId, actor }) {
    if (input.startDate && input.endDate && input.endDate < input.startDate) throw invalid('The end date is before the start date.', { field: 'endDate' });
    const client = input.clientId ? await orgRecord(strapi, CLIENT, input.clientId, orgId) : null;
    if (input.clientId && !client) throw invalid('That client was not found.', { field: 'clientId' });
    const tasks = input.tasks || [];
    const names = await people(strapi, orgId, actor, tasks.map((t) => t.assigneeUserId));
    return { title: 'New project', summary: tasks.length ? `Create "${input.name}" with ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}` : `Create "${input.name}"`, warnings: [], fields: [...rows([['Project', input.name], ['Client', client?.companyName], ['Starts', input.startDate], ['Ends', input.endDate], ['About', input.description]]), ...taskRows(tasks, names)] };
  },
  async execute(input, { orgId, userId, actor }) {
    const { tasks = [], clientId, ...rest } = input;
    await people(strapi, orgId, actor, tasks.map((t) => t.assigneeUserId));
    const out = await runController(strapi, PROJECT, 'create', { state: actor.ctx.state, body: { ...rest, slug: `${slugify(input.name)}-${Date.now().toString(36)}`, projectManager: userId, ...(clientId && { clientAccount: clientId }) } });
    const made = await makeTasks(strapi, { orgId, userId, projectId: out.data.id }, tasks);
    const row = await strapi.entityService.findOne(PROJECT, out.data.id);
    return { result: { id: row.id, name: row.name, app: 'pm', url: projectUrl(row) }, undoData: { id: row.id, updatedAt: row.updatedAt, tasks: made }, subject: { type: 'project', id: row.id }, summary: `Created project "${row.name}"${made.length ? ` with ${made.length} tasks` : ''}` };
  },
  async undo({ tasks, ...project }, ctx) {
    assertUndoWindow(ctx.record);
    const linked = await strapi.entityService.findMany(TASK, { filters: { organization: ctx.orgId, projects: { id: project.id } }, fields: ['updatedAt'], limit: 500 });
    const known = new Map(tasks.map((t) => [t.id, t.updatedAt]));
    if (linked.some((t) => !known.has(t.id) || !sameInstant(t.updatedAt, known.get(t.id)))) throw new AiError('People have started working in this project, so it was kept.', { code: 'AI_UNDO_CHANGED', status: 409 });
    await removeCreated(strapi, PROJECT, project, ctx);
    for (const t of tasks) await removeCreated(strapi, TASK, { id: t.id }, ctx);
  },
});

const createTasks = (strapi) => ({
  key: 'work.create_tasks', action: 'work.task.create_many', app: 'pm', label: 'create several tasks', permission: { app: 'pm', module: 'tasks', access: 'write' },
  description: `Propose up to ${MAX_TASKS} tasks at once, or a task for a teammate, optionally in a project. The user confirms on one card.`,
  schema: { properties: { projectId: { type: 'integer', min: 1 }, tasks: { type: 'array', required: true, minItems: 1, maxItems: MAX_TASKS, items: TASK_ITEM } } },
  canWrite: async (actor, _i, orgId) => hasWrite(actor, 'pm', 'tasks') && (await appIsFull(strapi, orgId, 'pm')),
  async preview(input, { orgId, actor }) {
    if (!input.projectId && isPmOrgMemberRole(actor.ctx)) throw invalid('Pick a project for these tasks.', { field: 'projectId' });
    const project = input.projectId ? await visibleProject(strapi, actor, orgId, input.projectId) : null;
    const names = await people(strapi, orgId, actor, input.tasks.map((t) => t.assigneeUserId));
    const n = input.tasks.length;
    return { title: n === 1 ? 'New task' : 'New tasks', summary: `Create ${n} ${n === 1 ? 'task' : 'tasks'}${project ? ` in ${project.name}` : ''}`, fields: taskRows(input.tasks, names), warnings: [] };
  },
  async execute(input, { orgId, userId, actor }) {
    if (!input.projectId && isPmOrgMemberRole(actor.ctx)) throw invalid('Pick a project for these tasks.');
    const project = input.projectId ? await visibleProject(strapi, actor, orgId, input.projectId) : null;
    await people(strapi, orgId, actor, input.tasks.map((t) => t.assigneeUserId));
    const made = await makeTasks(strapi, { orgId, userId, projectId: project?.id }, input.tasks);
    const label = made.length === 1 ? input.tasks[0].name : `${made.length} tasks`;
    return { result: { name: label, app: 'pm', url: made.length === 1 ? `/tasks/${made[0].id}` : project ? projectUrl(project) : '/tasks' }, undoData: { made }, summary: `Created ${made.length === 1 ? `task "${label}"` : label}` };
  },
  async undo({ made }, ctx) {
    assertUndoWindow(ctx.record);
    let kept = 0;
    for (const m of made) await removeCreated(strapi, TASK, m, ctx).catch(() => { kept += 1; });
    if (kept === made.length) throw new AiError('These tasks were edited since, so they were kept.', { code: 'AI_UNDO_CHANGED', status: 409 });
  },
});

const LABELS = { name: 'Task', status: 'Status', priority: 'Priority', dueDate: 'Due date', assigneeUserId: 'Assigned to', estimatedHours: 'Estimated hours', description: 'Description' };
const COLUMN = { dueDate: 'scheduledDate', assigneeUserId: 'assignee' };
const updateTask = (strapi) => {
  const load = async (input, orgId) => {
    const row = await orgRecord(strapi, TASK, input.taskId, orgId, { organization: { fields: ['id'] }, assignee: { fields: ['id', 'username', 'firstName', 'lastName'] } });
    if (!row) throw invalid('That task was not found.', { field: 'taskId' });
    return row;
  };
  /** Same visibility check as opening the task in Work. */
  const mustSee = (actor, id) => runController(strapi, TASK, 'findOne', { state: actor.ctx.state, params: { id } });
  return {
    key: 'work.update_task', action: 'work.task.update', app: 'pm', label: 'update a task', permission: { app: 'pm', module: 'tasks', access: 'write' },
    description: 'Propose changes to a task: status (COMPLETED when it is done), due date, priority, who does it, hours or wording. The user confirms on a card.',
    schema: { properties: { taskId: { type: 'integer', required: true, min: 1, description: 'Look it up first' }, name: { type: 'string', maxLength: 200 }, status: { type: 'string', enum: STATUSES }, priority: { type: 'string', enum: PRIORITIES }, dueDate: date, assigneeUserId: { type: 'integer', min: 1 }, estimatedHours: { type: 'number', min: 0, max: 1000 }, description: { type: 'string', maxLength: 2000 } } },
    canWrite: async (actor, _i, orgId) => hasWrite(actor, 'pm', 'tasks') && (await appIsFull(strapi, orgId, 'pm')),
    async preview(input, { orgId, actor }) {
      const row = await load(input, orgId);
      await mustSee(actor, row.id);
      const keys = Object.keys(LABELS).filter((k) => input[k] !== undefined);
      if (!keys.length) throw invalid('Say what should change.');
      if (isPmOrgMemberRole(actor.ctx) && relId(row.assignee) !== actor.id && keys.some((k) => k !== 'status')) throw new AiError('You can only change the status of a task that is not yours.', { code: 'AI_ACTION_FORBIDDEN', status: 403 });
      const names = await people(strapi, orgId, actor, [input.assigneeUserId]);
      const fmt = { status: sentence, priority: sentence, dueDate: (v) => String(v).slice(0, 10) };
      const show = (k, v) => (v === null || v === undefined || v === '' ? 'Empty' : fmt[k] ? fmt[k](v) : v);
      return {
        verb: 'update', title: 'Update task', summary: row.name, warnings: [],
        fields: keys.map((k) => ({ label: LABELS[k], value: k === 'description' ? input[k] : k === 'assigneeUserId' ? `${nameOf(row.assignee) || 'Nobody'} → ${names.get(input[k]) || 'You'}` : `${show(k, row[COLUMN[k] || k])} → ${show(k, input[k])}` })),
      };
    },
    async execute(input, { orgId, actor }) {
      const row = await load(input, orgId);
      const data = {};
      const before = {};
      for (const k of Object.keys(LABELS)) {
        if (input[k] === undefined) continue;
        const c = COLUMN[k] || k;
        data[c] = k === 'dueDate' ? dueIso(input[k]) : input[k];
        before[c] = c === 'assignee' ? relId(row.assignee) : row[c] ?? null;
      }
      await runController(strapi, TASK, 'update', { state: actor.ctx.state, params: { id: row.id }, body: data });
      const fresh = await strapi.entityService.findOne(TASK, row.id);
      return { result: { id: row.id, name: fresh.name, app: 'pm', url: `/tasks/${row.id}` }, undoData: { id: row.id, before, updatedAt: fresh.updatedAt }, subject: { type: 'task', id: row.id }, summary: `Updated task "${fresh.name}"` };
    },
    async undo({ id, before, updatedAt }, { orgId, record, actor }) {
      assertUndoWindow(record);
      const row = await orgRecord(strapi, TASK, id, orgId);
      if (!row) return;
      if (!sameInstant(row.updatedAt, updatedAt)) throw new AiError('This task was edited again since, so it was left as it is.', { code: 'AI_UNDO_CHANGED', status: 409 });
      await runController(strapi, TASK, 'update', { state: actor.ctx.state, params: { id }, body: before });
    },
  };
};

module.exports = [createProject, createTasks, updateTask];
