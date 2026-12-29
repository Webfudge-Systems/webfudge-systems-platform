'use strict';

/**
 * work.create_task: one task in Fudge Work (PM), assigned to the person who asked. No assignee
 * picker on purpose: assigning other people goes through PM's own approval flow, not the assistant.
 */

const { AiError } = require('@webfudge/ai');
const { hasWrite, appIsFull, orgRecord, undoWindowMs, sameInstant, invalid } = require('./common');
const { buildProjectListFiltersForUser, isPmOrgMemberRole } = require('../../../../rbac');

const TASK_UID = 'api::task.task';
const PROJECT_UID = 'api::project.project';

const schema = {
  properties: {
    name: { type: 'string', required: true, maxLength: 200 },
    description: { type: 'string', maxLength: 2000 },
    priority: { type: 'string', enum: ['low', 'medium', 'high'], default: 'medium' },
    dueDate: { type: 'string', format: 'date', description: 'YYYY-MM-DD' },
    projectId: { type: 'integer', min: 1, description: 'Project to put the task in (required for members)' },
  },
};

module.exports = (strapi) => {
  /** The project, only if this user can see it (same visibility filters as the project list). */
  async function visibleProject(actor, orgId, projectId) {
    if (!actor.id) return null;
    const filters = { ...buildProjectListFiltersForUser(actor.ctx, orgId, actor.id) };
    const and = [{ id: Number(projectId) }];
    const rows = await strapi.entityService.findMany(PROJECT_UID, { filters: { $and: [filters, ...and] }, fields: ['name'], limit: 1 });
    return rows[0] || null;
  }

  return {
    key: 'work.create_task',
    action: 'work.task.create',
    app: 'pm',
    label: 'create a task',
    permission: { app: 'pm', module: 'tasks', access: 'write' },
    description: 'Propose a new task assigned to the user. Nothing is created until the user confirms the card shown in chat.',
    schema,

    async canWrite(actor, _input, orgId) {
      return hasWrite(actor, 'pm', 'tasks') && (await appIsFull(strapi, orgId, 'pm'));
    },

    async preview(input, { orgId, actor }) {
      let project = null;
      if (input.projectId) {
        project = await visibleProject(actor, orgId, input.projectId);
        if (!project) throw invalid('That project was not found, or you do not have access to it.', { field: 'projectId' });
      } else if (isPmOrgMemberRole(actor.ctx)) {
        throw invalid('Pick a project for this task. Members can only create tasks inside projects they belong to.', { field: 'projectId' });
      }
      return {
        title: 'New task',
        summary: `Create task "${input.name}"${project ? ` in ${project.name}` : ''}`,
        fields: [
          ['Task', input.name],
          ['Project', project?.name],
          ['Priority', input.priority || 'medium'],
          ['Due date', input.dueDate],
          ['Assigned to', 'You'],
          ['Description', input.description],
        ]
          .filter(([, v]) => v)
          .map(([label, value]) => ({ label, value })),
        warnings: [],
      };
    },

    async execute(input, { orgId, userId, actor }) {
      const { projectId, dueDate, ...rest } = input;
      if (projectId && !(await visibleProject(actor, orgId, projectId))) throw new Error('Project not found.');
      if (!projectId && isPmOrgMemberRole(actor.ctx)) throw new Error('Pick a project for this task.');
      const data = {
        ...rest,
        priority: input.priority || 'medium',
        organization: orgId,
        assignee: userId,
        assigner: userId,
        assignmentApprovalStatus: 'not_required',
        status: 'SCHEDULED',
        completedAt: null,
      };
      if (dueDate) data.scheduledDate = new Date(`${dueDate}T00:00:00.000Z`).toISOString();
      if (projectId) data.projects = { set: [projectId] };
      const task = await strapi.entityService.create(TASK_UID, { data });
      const fresh = await strapi.entityService.findOne(TASK_UID, task.id);
      return {
        result: { id: task.id, name: task.name, app: 'pm', url: `/tasks/${task.id}` },
        undoData: { taskId: task.id, updatedAt: fresh.updatedAt },
        subject: { type: 'task', id: task.id },
        summary: `Created task "${task.name}"`,
      };
    },

    async undo({ taskId, updatedAt }, { orgId, record }) {
      if (Date.now() - new Date(record.executedAt).getTime() > undoWindowMs()) throw new AiError('The undo window for this task has passed.', { code: 'AI_UNDO_EXPIRED', status: 409 });
      const row = await orgRecord(strapi, TASK_UID, taskId, orgId);
      if (!row) return;
      if (!sameInstant(row.updatedAt, updatedAt)) throw new AiError('This task was edited after it was created, so it was not removed.', { code: 'AI_UNDO_CHANGED', status: 409 });
      await strapi.entityService.delete(TASK_UID, taskId);
    },
  };
};
