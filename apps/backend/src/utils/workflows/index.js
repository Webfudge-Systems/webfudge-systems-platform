'use strict';

const engine = require('./engine');
const { ACTIONS } = require('./actions');
const { EVENTS, TRIGGER_EVENT } = require('./events');

/** Fire-and-forget hook for existing code paths: `emit(strapi, 'deal.won', { orgId, payload, eventId })`. Never throws, no-op on Internal. */
function emit(strapi, event, opts) {
  return engine.emitEvent(strapi, event, opts).catch(() => []);
}

/** Tasks past their due date emit task.overdue once each (the event id makes it idempotent). */
async function emitOverdueTasks(strapi, now = new Date()) {
  const wfs = await strapi.entityService.findMany(engine.UID.workflow, { filters: { status: 'active', archived: false, triggerEvent: 'task.overdue' }, populate: ['organization'], limit: 500 });
  const orgIds = [...new Set(wfs.map((w) => Number(w.organization?.id ?? w.organization)).filter(Boolean))];
  let n = 0;
  for (const orgId of orgIds) {
    const tasks = await strapi.entityService.findMany('api::task.task', {
      filters: { organization: orgId, scheduledDate: { $lt: now.toISOString() }, status: { $notIn: ['COMPLETED', 'CANCELLED'] } },
      populate: ['assignee'], limit: 200,
    });
    for (const t of tasks) {
      await emit(strapi, 'task.overdue', {
        orgId, eventId: `task.overdue:${t.id}:${t.scheduledDate}`,
        payload: { task: { id: t.id, name: t.name, priority: t.priority, status: t.status, dueDate: t.scheduledDate, assignedTo: t.assignee?.id ?? null } },
      });
      n += 1;
    }
  }
  return n;
}

/** Deal update: deal.updated / deal.stage_changed / deal.won (called once per update, after the write). */
function emitDealEvents(strapi, { orgId, actorId, before, after, changedKeys }) {
  const changed = Array.isArray(changedKeys) ? changedKeys : Object.keys(changedKeys || {});
  if (!changed.length) return;
  const deal = { id: after.id, name: after.name, stage: after.stage, value: after.value, priority: after.priority, assignedTo: before?.assignedTo?.id ?? before?.assignedTo ?? null, leadCompany: before?.leadCompany?.id ?? null };
  const base = { orgId, actorId, payload: { deal, previous: { stage: before?.stage, value: before?.value }, changed } };
  const at = after.updatedAt || Date.now();
  emit(strapi, 'deal.updated', { ...base, eventId: `deal.updated:${after.id}:${at}` });
  if (before?.stage !== after.stage) {
    emit(strapi, 'deal.stage_changed', { ...base, eventId: `deal.stage_changed:${after.id}:${at}` });
    if (after.stage === 'won') emit(strapi, 'deal.won', { ...base, eventId: `deal.won:${after.id}:${at}` });
  }
}

module.exports = { ...engine, emit, emitEvent: engine.emitEvent, emitOverdueTasks, emitDealEvents, ACTIONS, EVENTS, TRIGGER_EVENT };
