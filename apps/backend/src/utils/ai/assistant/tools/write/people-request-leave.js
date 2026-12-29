'use strict';

/** people.request_leave: the user's OWN leave request, sent to their manager as pending once they confirm the card. Same checks as the Leave screen. */

const { AiError } = require('@webfudge/ai');
const { appIsFull, undoWindowMs, orgRecord } = require('./common');

const REQUEST_UID = 'api::people.people-leave-request';
const EMP_UID = 'api::people.people-employee';

const schema = {
  properties: {
    leaveTypeId: { type: 'integer', required: true, min: 1, description: 'From people.my_leave' },
    fromDate: { type: 'string', format: 'date', required: true, description: 'YYYY-MM-DD' },
    toDate: { type: 'string', format: 'date', description: 'YYYY-MM-DD, defaults to fromDate' },
    halfDay: { type: 'boolean', description: 'Only for a single date' },
    reason: { type: 'string', maxLength: 300 },
  },
};

module.exports = (strapi) => {
  const myRecord = async (orgId, userId) => (await strapi.entityService.findMany(EMP_UID, { filters: { organization: orgId, user: userId, status: { $ne: 'exited' } }, limit: 1 }))[0] || null;
  /** Service errors carry a plain message for the user; pass it through as an assistant error. */
  const asAi = (e) => (e.status ? new AiError(e.message, { code: 'AI_INVALID_INPUT', status: e.status }) : e);
  const plan = async (orgId, userId, input) => {
    const me = await myRecord(orgId, userId);
    if (!me) throw new AiError('You have no employee record in Fudge People yet.', { code: 'AI_INVALID_INPUT', status: 409 });
    return require('../../../../people/attendance').planLeave(orgId, me.id, { ...input, leaveType: input.leaveTypeId }).catch((e) => { throw asAi(e); });
  };
  return {
    key: 'people.request_leave',
    action: 'people.leave.request',
    app: 'people',
    label: 'create a leave request',
    permission: { app: 'people', module: 'leave', access: 'write' },
    description: "Propose a leave request for the user themselves. It goes to their manager for approval only after the user confirms the card. Call people.my_leave first for the leave type id.",
    schema,
    canWrite: async (actor, _input, orgId) => Boolean(actor.id && (await appIsFull(strapi, orgId, 'people')) && (await myRecord(orgId, actor.id))),
    async preview(input, { orgId, userId, actor }) {
      const p = await plan(orgId, userId ?? actor?.id, input);
      return {
        title: 'Leave request',
        summary: `Ask for ${p.days} ${p.days === 1 ? 'day' : 'days'} of ${p.type.name}`,
        fields: [['Type', p.type.name], ['From', p.fromDate], ['To', p.toDate], ['Days', String(p.days)], ['Left after this', p.available == null ? null : String(Math.round((p.available - p.days) * 10) / 10)], ['Reason', input.reason]].filter(([, v]) => v).map(([label, value]) => ({ label, value })),
        warnings: [],
      };
    },
    async execute(input, { orgId, userId }) {
      const p = await plan(orgId, userId, input);
      const row = await require('../../../../people/attendance').requestLeave({ orgId, userId, employeeId: p.employee.id, isHr: false, team: new Set() }, { ...input, leaveType: input.leaveTypeId }).catch((e) => { throw asAi(e); });
      return {
        result: { id: row.id, name: `${p.type.name}, ${p.fromDate}`, app: 'people', url: '/leave' },
        undoData: { requestId: row.id },
        subject: { type: 'leave_request', id: row.id },
        summary: `Requested ${p.days} days of ${p.type.name} from ${p.fromDate}`,
      };
    },
    async undo({ requestId }, { orgId, record }) {
      if (Date.now() - new Date(record.executedAt).getTime() > undoWindowMs()) throw new AiError('The undo window for this request has passed.', { code: 'AI_UNDO_EXPIRED', status: 409 });
      const row = await orgRecord(strapi, REQUEST_UID, requestId, orgId);
      if (!row) return;
      if (row.status !== 'pending') throw new AiError('This request was already decided, so it was not removed.', { code: 'AI_UNDO_CHANGED', status: 409 });
      await strapi.entityService.update(REQUEST_UID, requestId, { data: { status: 'cancelled' } });
    },
  };
};
