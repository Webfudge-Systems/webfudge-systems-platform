'use strict';

const { AiError } = require('@webfudge/ai');
const { canAccess } = require('../../../../rbac');
const { isSaas } = require('../../../../platform');

const relId = (v) => (v && typeof v === 'object' ? v.id ?? null : v ?? null);

const MINUTE = 60 * 1000;
const env = (name, fallback) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/** A pending proposal can be confirmed for this long. */
const proposalTtlMs = () => env('AI_ASSISTANT_PROPOSAL_TTL_MINUTES', 30) * MINUTE;
/** A confirmed record can be undone from the chat card for this long. */
const undoWindowMs = () => env('AI_ASSISTANT_UNDO_WINDOW_MINUTES', 24 * 60) * MINUTE;
/** Open (unconfirmed) proposals one user may hold at once. */
const maxPendingPerUser = () => env('AI_ASSISTANT_MAX_PENDING', 10);

const invalid = (message, details) => new AiError(message, { code: 'AI_WRITE_INVALID_INPUT', status: 422, details });

/** RBAC: the same module-level write check the REST controllers use (utils/rbac). */
const hasWrite = (actor, app, moduleKey) => canAccess(actor.ctx, app, moduleKey, 'write');

/** SaaS: the app must be in full access (not read-only or locked), like the approve endpoint requires. */
async function appIsFull(strapi, orgId, app) {
  if (!isSaas()) return true;
  const { getOrgAccess } = require('../../../../saas-access');
  const access = (await getOrgAccess(strapi, orgId))[app];
  return Boolean(access && access.access === 'full');
}

/** Loads a record by id and returns it only if it belongs to the organization. */
async function orgRecord(strapi, uid, id, orgId, populate = { organization: { fields: ['id'] } }) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return null;
  const row = await strapi.entityService.findOne(uid, n, { populate });
  if (!row || String(relId(row.organization)) !== String(orgId)) return null;
  return row;
}

/** Same time the row was last written, to detect "changed since the AI created it" before an undo. */
const sameInstant = (a, b) => new Date(a).getTime() === new Date(b).getTime();

module.exports = { relId, proposalTtlMs, undoWindowMs, maxPendingPerUser, invalid, hasWrite, appIsFull, orgRecord, sameInstant };
