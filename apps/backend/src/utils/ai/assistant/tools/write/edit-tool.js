'use strict';

/**
 * One shape for every "change an existing record" tool: show old → new on the card, save through the record's own
 * controller, and put the old values back on undo (only while nobody touched the record since).
 */

const { AiError } = require('@webfudge/ai');
const { requireOwnerOrModuleManage, canAccess } = require('../../../../rbac');
const { runController } = require('../../run-controller');
const { hasWrite, appIsFull, orgRecord, invalid, relId, undoWindowMs, sameInstant } = require('./common');

const MEMBER_UID = 'api::organization-user.organization-user';
const nameOf = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ') || u?.username || null;
const sentence = (v) => { const s = String(v).replace(/_/g, ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
const money = (v) => Number(v).toLocaleString('en-IN');
const show = (v) => (v === null || v === undefined || v === '' ? 'Empty' : v);
/** Card rows, without the empty ones. */
const rows = (list) => list.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([label, value]) => ({ label, value }));

/** An active teammate, or a plain error the model can pass on. */
async function teammate(strapi, orgId, userId) {
  const [m] = await strapi.entityService.findMany(MEMBER_UID, { filters: { organization: orgId, user: { id: Number(userId) }, isActive: true }, populate: { user: { fields: ['id', 'username', 'firstName', 'lastName'] } }, limit: 1 });
  if (!m?.user) throw invalid('That teammate was not found. Look them up first.', { field: 'ownerUserId' });
  return m.user;
}

function assertUndoWindow(record) {
  if (Date.now() - new Date(record.executedAt).getTime() > undoWindowMs()) throw new AiError('It is too late to undo this one.', { code: 'AI_UNDO_EXPIRED', status: 409 });
}

/** Deletes what a create tool made, unless someone edited it since. */
async function removeCreated(strapi, uid, { id, updatedAt }, { orgId, record }) {
  assertUndoWindow(record);
  const row = await orgRecord(strapi, uid, id, orgId);
  if (!row) return;
  if (updatedAt && !sameInstant(row.updatedAt, updatedAt)) throw new AiError('This was edited after it was created, so it was not removed.', { code: 'AI_UNDO_CHANGED', status: 409 });
  await strapi.entityService.delete(uid, id);
}

/**
 * @param {object} def { key, action, label, description, module, uid, controller?, noun, idField, title(row), url(id), subjectType,
 *   fields: { name: { schema, label, format?, column? } }, check?(input, row, env) }
 */
function editTool(strapi, def) {
  const col = (k) => def.fields[k].column || k;
  const changesOf = (input) => Object.keys(def.fields).filter((k) => input[k] !== undefined);

  async function loadFor(input, orgId, actor) {
    const row = await orgRecord(strapi, def.uid, input[def.idField], orgId, { organization: { fields: ['id'] }, assignedTo: { fields: ['id', 'username', 'firstName', 'lastName'] } });
    if (!row) throw invalid(`That ${def.noun} was not found.`, { field: def.idField });
    requireOwnerOrModuleManage({ state: actor.ctx.state, forbidden: (m) => { throw new AiError(m, { code: 'AI_ACTION_FORBIDDEN', status: 403 }); } }, 'crm', def.module, row);
    if (input.ownerUserId && !canAccess(actor.ctx, 'crm', def.module, 'manage')) throw new AiError(`Only managers can hand a ${def.noun} to someone else.`, { code: 'AI_ACTION_FORBIDDEN', status: 403 });
    return row;
  }

  return {
    key: def.key,
    action: def.action,
    app: 'crm',
    label: def.label,
    permission: { app: 'crm', module: def.module, access: 'write' },
    description: def.description,
    schema: { properties: { [def.idField]: { type: 'integer', required: true, min: 1, description: `Which ${def.noun}: look it up first` }, ...Object.fromEntries(Object.entries(def.fields).map(([k, f]) => [k, f.schema])) } },

    canWrite: async (actor, _input, orgId) => hasWrite(actor, 'crm', def.module) && (await appIsFull(strapi, orgId, 'crm')),

    async preview(input, { orgId, actor }) {
      const row = await loadFor(input, orgId, actor);
      const keys = changesOf(input);
      if (!keys.length) throw invalid('Say what should change.');
      if (def.check) await def.check(input, row, { orgId });
      const fields = [];
      for (const k of keys) {
        const f = def.fields[k];
        const now = k === 'ownerUserId' ? nameOf(row.assignedTo) : row[col(k)];
        const next = k === 'ownerUserId' ? nameOf(await teammate(strapi, orgId, input[k])) : input[k];
        const fmt = (v) => (v === null || v === undefined || v === '' ? 'Empty' : f.format ? f.format(v) : v);
        fields.push({ label: f.label, value: f.long ? String(show(next)) : `${fmt(now)} → ${fmt(next)}` });
      }
      return { verb: 'update', title: `Update ${def.noun}`, summary: def.title(row), fields, warnings: [] };
    },

    async execute(input, { orgId, actor }) {
      const row = await loadFor(input, orgId, actor);
      const data = {};
      const before = {};
      for (const k of changesOf(input)) {
        const c = k === 'ownerUserId' ? 'assignedTo' : col(k);
        data[c] = input[k];
        before[c] = k === 'ownerUserId' ? relId(row.assignedTo) : row[c] ?? null;
      }
      await runController(strapi, def.controller || def.uid, 'update', { state: actor.ctx.state, params: { id: row.id }, body: data });
      const fresh = await strapi.entityService.findOne(def.uid, row.id);
      return {
        result: { id: row.id, name: def.title(fresh), app: 'crm', url: def.url(row.id) },
        undoData: { id: row.id, before, updatedAt: fresh.updatedAt },
        subject: { type: def.subjectType, id: row.id },
        summary: `Updated ${def.noun} "${def.title(fresh)}"`,
      };
    },

    async undo({ id, before, updatedAt }, { orgId, record, actor }) {
      assertUndoWindow(record);
      const row = await orgRecord(strapi, def.uid, id, orgId);
      if (!row) return;
      if (!sameInstant(row.updatedAt, updatedAt)) throw new AiError(`This ${def.noun} was edited again since, so it was left as it is.`, { code: 'AI_UNDO_CHANGED', status: 409 });
      await runController(strapi, def.controller || def.uid, 'update', { state: actor.ctx.state, params: { id }, body: before });
    },
  };
}

module.exports = { editTool, removeCreated, assertUndoWindow, teammate, nameOf, sentence, money, rows };
