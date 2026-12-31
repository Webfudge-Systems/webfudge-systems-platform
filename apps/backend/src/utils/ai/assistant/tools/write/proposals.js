'use strict';

/**
 * Proposals: the only way an assistant write tool touches data. A proposal is a row in the
 * existing approval queue (api::ai.ai-action, status pending_approval, outbound=false) that waits
 * for a human. Nothing here executes a tool: execution happens in the action runner's `approve`,
 * which the chat card calls through POST /api/ai/actions/:id/approve with the user's own session.
 * There is deliberately no function in this module that confirms, and none is passed to tools.
 */

const crypto = require('node:crypto');
const { AiError } = require('@webfudge/ai');
const { ACTION_UID } = require('../../../actions');
const { proposalTtlMs, maxPendingPerUser } = require('./common');
const { validateInput } = require('./validate');

const FEATURE_PREFIX = 'assistant.write:';
const DEDUPE_EXECUTED_MS = 10 * 60 * 1000;
const PENDING = 'pending_approval';

function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

/** One key per (org, user, conversation, action, cleaned input): the same proposal is never stored twice. */
function idempotencyKey({ orgId, userId, conversationId, action, input }) {
  return crypto.createHash('sha256').update(stable({ orgId, userId, conversationId: conversationId ?? null, action, input })).digest('hex').slice(0, 40);
}

const locks = new Map();
/** Serializes concurrent proposals with the same key in this process (the model may emit parallel tool calls). */
async function withLock(key, fn) {
  const prev = locks.get(key) || Promise.resolve();
  let release;
  const next = new Promise((r) => (release = r));
  locks.set(key, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === next) locks.delete(key);
  }
}

/** The shape the tool loop hands to the model, and the panel renders as a card. */
function proposalView(record, extra = {}) {
  const meta = record.aiMeta || {};
  return {
    status: 'awaiting_confirmation',
    proposalId: record.id,
    tool: meta.toolKey,
    expiresAt: meta.expiresAt,
    preview: meta.preview,
    ...extra,
    note: 'Nothing has happened yet. The user must press Confirm on the card. Do not say it is done.',
  };
}

function createProposalService(strapi, runner, tools) {
  const byKey = new Map(tools.map((t) => [t.key, t]));

  /** Pending proposals past their expiry are closed so the queue never holds stale drafts. */
  async function sweepExpired(orgId) {
    const rows = await strapi.entityService.findMany(ACTION_UID, { filters: { orgKey: Number(orgId), status: PENDING, feature: { $startsWith: FEATURE_PREFIX } }, limit: 200 });
    const now = Date.now();
    let closed = 0;
    for (const row of rows) {
      const exp = row.aiMeta?.expiresAt ? Date.parse(row.aiMeta.expiresAt) : null;
      if (exp && exp < now) {
        const res = await strapi.db.query(ACTION_UID).updateMany({ where: { id: row.id, status: PENDING }, data: { status: 'rejected', error: 'Expired before it was confirmed.', decidedAt: new Date() } });
        closed += res?.count || 0;
      }
    }
    return closed;
  }

  /**
   * Called by a write tool's `run` from the tool loop. Validates, checks permission, previews and
   * queues. Returns the "awaiting confirmation" payload; never executes.
   * @param {object} p { toolKey, rawInput, actor, orgId, conversationId? }
   */
  async function propose({ toolKey, rawInput, actor, orgId, conversationId = null }) {
    const tool = byKey.get(toolKey);
    if (!tool) throw new AiError(`Unknown write tool "${toolKey}"`, { code: 'AI_ACTION_UNKNOWN', status: 400 });
    if (!orgId || !actor?.id) throw new AiError('Sign in to an organization first.', { code: 'NO_ORGANIZATION', status: 403 });

    const input = validateInput(tool.schema, rawInput);
    const userId = actor.id;
    const key = idempotencyKey({ orgId, userId, conversationId, action: tool.action, input });
    const feature = `${FEATURE_PREFIX}${key}`;

    return withLock(`${orgId}:${key}`, async () => {
      await sweepExpired(orgId);

      const existing = await strapi.entityService.findMany(ACTION_UID, {
        filters: { orgKey: Number(orgId), feature, status: { $in: [PENDING, 'executing', 'executed'] } },
        sort: { createdAt: 'desc' },
        limit: 1,
      });
      const hit = existing[0];
      if (hit && (hit.status !== 'executed' || Date.now() - new Date(hit.executedAt || hit.createdAt).getTime() < DEDUPE_EXECUTED_MS)) {
        const view = proposalView({ id: hit.id, aiMeta: hit.aiMeta });
        return hit.status === PENDING ? { ...view, deduplicated: true } : { status: hit.status === 'executed' ? 'already_confirmed' : 'confirming', proposalId: hit.id, tool: toolKey, result: hit.result || null, note: 'This was already confirmed by the user. Do not propose it again.' };
      }

      // Permission as the acting user BEFORE we preview anything about the org's data.
      if (!(await tool.canWrite(actor, input, orgId))) {
        throw new AiError(`You do not have permission to ${tool.label}.`, { code: 'AI_ACTION_FORBIDDEN', status: 403, details: { action: tool.action } });
      }

      const open = await strapi.entityService.count(ACTION_UID, { filters: { orgKey: Number(orgId), actor: userId, status: PENDING, feature: { $startsWith: FEATURE_PREFIX } } });
      if (open >= maxPendingPerUser()) {
        throw new AiError('You have too many unconfirmed suggestions. Confirm or cancel some first.', { code: 'AI_TOO_MANY_PENDING', status: 429 });
      }

      // Work worth doing once (an automation's steps) is kept with the proposal, so what is confirmed is what was shown.
      const draft = tool.prepare ? await tool.prepare(input, { orgId, actor }) : null;
      const preview = { ...(await tool.preview(input, { orgId, actor, draft })), undoable: Boolean(tool.undo) };
      const expiresAt = new Date(Date.now() + proposalTtlMs()).toISOString();
      const record = await runner.propose({
        key: tool.action,
        actor,
        orgId,
        input,
        feature,
        summary: preview.summary,
        aiMeta: { source: 'assistant', toolKey, conversationId, idempotencyKey: key, expiresAt, preview, ...(draft && { draft }) },
      });
      return proposalView(record);
    });
  }

  return { propose, sweepExpired, idempotencyKey };
}

module.exports = { createProposalService, idempotencyKey, proposalView, FEATURE_PREFIX };
