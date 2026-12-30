'use strict';

/**
 * G18 agent action: turn the next steps the call coach found into CRM tasks. Runs through the shared action
 * runner, so it lands in the AI action log + activity feed, and one click undoes it (deletes those tasks).
 */

const { canAccess } = require('../rbac');

const TASK_UID = 'api::task.task';
const KEY = 'grow.call.create_followups';
const relId = (v) => (v && typeof v === 'object' ? v.id ?? null : v ?? null);

function register(r, strapi) {
  r.define({
    key: KEY,
    label: 'create follow-up tasks from a call',
    // Proposing: the service checked the person may coach this call / meeting and sets `callCoach`.
    // Undoing from the action log (a person, no flag): same bar as editing leads.
    permission: (actor) => actor?.callCoach === true || canAccess(actor?.ctx, 'crm', 'leads', 'write'),
    describe: (input) => `Create ${(input.items || []).length} follow-up task(s) from ${input.sourceType} #${input.sourceId}`,
    async execute(input, { orgId, actor }) {
      const taskIds = [];
      for (const it of input.items || []) {
        const due = new Date(Date.now() + Math.max(0, Number(it.dueInDays) || 1) * 864e5);
        due.setUTCHours(12, 0, 0, 0);
        const task = await strapi.entityService.create(TASK_UID, {
          data: {
            name: String(it.title).slice(0, 140),
            description: `Follow-up from your ${input.sourceType === 'meeting' ? 'meeting' : 'call'}${input.sourceLabel ? ` with ${input.sourceLabel}` : ''}. Suggested by Fudge Nexa.`,
            status: 'SCHEDULED',
            priority: 'medium',
            scheduledDate: due,
            organization: orgId,
            assignee: input.assigneeId || actor?.id || null,
            assigner: actor?.id || null,
            leadCompany: input.leadCompanyId || null,
            deal: input.dealId || null,
            tags: ['ai-call-coach'],
          },
        });
        taskIds.push(task.id);
      }
      return {
        result: { taskIds },
        undoData: { taskIds },
        subject: input.leadCompanyId ? { type: 'lead_company', id: input.leadCompanyId } : null,
        summary: `Created ${taskIds.length} follow-up task${taskIds.length === 1 ? '' : 's'} from ${input.sourceType} #${input.sourceId}`,
      };
    },
    async undo({ taskIds }, { orgId }) {
      for (const id of taskIds || []) {
        const t = await strapi.entityService.findOne(TASK_UID, id, { populate: { organization: { fields: ['id'] } } });
        if (t && String(relId(t.organization)) === String(orgId)) await strapi.entityService.delete(TASK_UID, id);
      }
    },
  });
}

module.exports = { register, KEY };
