'use strict';

/**
 * Connect WhatsApp templates (C7). Auth: global jwt-auth + app-access ('connect-templates' = connect app).
 * Listing and sending: any Connect role. Create / edit / submit / sync / delete: Manager+ (area "templates").
 * Every query filters by ctx.state.orgId (the service enforces it).
 */
const { isSaas } = require('../../../utils/platform');
const { connectCan } = require('../../../utils/connect-roles');
const realtime = require('../../../utils/connect-realtime');
const I = require('../../../utils/connect-inbox');
const X = require('../../../utils/connect-inbox-ext');
const T = require('../../../utils/connect-whatsapp/templates');

const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};
const intId = (v) => {
  const n = parseInt(String(v), 10);
  return Number.isNaN(n) || n <= 0 ? null : n;
};

/** Runs fn(orgId, role) after the SaaS / auth / org / role gates; maps service errors to HTTP. */
const guarded = (area, fn) => async (ctx) => {
  if (!isSaas()) return ctx.notFound('Not available');
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
  if (!ctx.state.orgId) return ctx.forbidden('No active organization');
  const role = await X.resolveRole(ctx);
  if (area && !connectCan(role, area)) return ctx.forbidden(`Requires ${area} access`);
  try {
    await fn(ctx, ctx.state.orgId, role);
  } catch (e) {
    if (!e.status) throw e;
    const details = { code: e.code, ...(e.errors ? { errors: e.errors } : {}), ...(e.variable ? { variable: e.variable } : {}), ...(e.expiresAt ? { expiresAt: e.expiresAt } : {}) };
    ctx.status = e.status;
    ctx.body = { data: null, error: { status: e.status, name: e.status === 400 ? 'ValidationError' : 'ApplicationError', message: e.message, details } };
  }
};

module.exports = {
  list: guarded(null, async (ctx, orgId) => {
    ctx.body = { data: await T.list(orgId, { channelId: ctx.query.channelId, status: ctx.query.status }) };
  }),
  getOne: guarded(null, async (ctx, orgId) => {
    ctx.body = { data: T.serialize(await T.get(orgId, ctx.params.id)) };
  }),
  create: guarded('templates', async (ctx, orgId) => {
    ctx.status = 201;
    ctx.body = { data: await T.create(orgId, ctx.state.user.id, body(ctx)) };
  }),
  update: guarded('templates', async (ctx, orgId) => {
    ctx.body = { data: await T.update(orgId, ctx.params.id, body(ctx)) };
  }),
  remove: guarded('templates', async (ctx, orgId) => {
    ctx.body = { data: await T.remove(orgId, ctx.params.id) };
  }),
  submit: guarded('templates', async (ctx, orgId) => {
    ctx.body = { data: await T.submit(orgId, ctx.params.id) };
  }),
  syncAll: guarded('templates', async (ctx, orgId) => {
    ctx.body = { data: await T.sync(orgId, body(ctx).channelId ?? ctx.query.channelId) };
  }),
  /** Renders with caller values (body.params, positional) or the saved sample values. No side effects. */
  preview: guarded(null, async (ctx, orgId) => {
    const t = await T.get(orgId, ctx.params.id);
    const params = body(ctx).params;
    ctx.body = { data: T.preview(t, Array.isArray(params) ? params.map(String) : undefined) };
  }),
  /** Sends an approved template into a conversation; works outside the 24h window. Goes through the normal inbox queue (consent + dispatch). */
  send: guarded(null, async (ctx, orgId, role) => {
    const b = body(ctx);
    const convId = intId(b.conversationId);
    const c = convId ? await I.loadConversation(orgId, convId) : null;
    if (!c) return ctx.notFound('Conversation not found');
    const message = await T.buildMessage(orgId, ctx.params.id, c, b.params && typeof b.params === 'object' ? b.params : {});
    const claim = await X.claimForReply({ orgId, conversationId: c.id, userId: ctx.state.user.id, role });
    if (!claim.ok) {
      ctx.status = 409;
      ctx.body = { error: { status: 409, name: 'ConflictError', message: claim.message, details: { assignee: claim.assignee } } };
      return;
    }
    if (claim.claimed) {
      c.assignee = { id: ctx.state.user.id };
      realtime.publish(orgId, { type: 'conversation.updated', conversation: I.serializeConversation(await I.loadConversation(orgId, c.id)) });
    }
    const msg = await I.queueOutboundMessage({ orgId, conversation: c, userId: ctx.state.user.id, message });
    ctx.status = 201;
    ctx.body = { data: I.serializeMessage({ ...msg, conversation: { id: c.id } }) };
  }),
};
