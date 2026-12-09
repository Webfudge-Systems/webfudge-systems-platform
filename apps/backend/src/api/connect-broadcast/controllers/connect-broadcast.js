'use strict';

/**
 * Connect broadcasts (C8, SaaS only). Manager / Admin / Owner (connectCan 'campaigns').
 * Auth via the global jwt-auth middleware + app-access ('connect-broadcasts' = connect app). Org comes from the verified session.
 */
const { isSaas } = require('../../../utils/platform');
const { connectCan } = require('../../../utils/connect-roles');
const X = require('../../../utils/connect-inbox-ext');
const B = require('../../../utils/connect-broadcasts');

const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};

const guarded = (fn, { status = 200 } = {}) => async (ctx) => {
  if (!isSaas()) return ctx.notFound('Not available');
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
  if (!ctx.state.orgId) return ctx.forbidden('No active organization');
  if (!connectCan(await X.resolveRole(ctx), 'campaigns')) return ctx.forbidden('Broadcasts require manager access');
  try {
    const out = await fn({ ctx, orgId: ctx.state.orgId, userId: ctx.state.user.id, id: ctx.params.id });
    ctx.status = status;
    ctx.body = out && out.data !== undefined && out.meta !== undefined ? out : { data: out };
  } catch (e) {
    if (e.status === 400) return ctx.badRequest(e.message, { code: e.code });
    if (e.status === 404) return ctx.notFound(e.message);
    if (e.status === 409) {
      ctx.status = 409;
      ctx.body = { error: { status: 409, name: 'ConflictError', message: e.message } };
      return;
    }
    if (e.status === 422) {
      ctx.status = 422;
      ctx.body = { error: { status: 422, name: 'UnprocessableEntityError', message: e.message, details: { code: e.code } } };
      return;
    }
    throw e;
  }
};

module.exports = {
  list: guarded(({ ctx, orgId }) => B.list({ orgId, ...ctx.query })),
  create: guarded(({ ctx, orgId, userId }) => B.create({ orgId, userId, input: body(ctx) }), { status: 201 }),
  get: guarded(({ orgId, id }) => B.get({ orgId, id })),
  update: guarded(({ ctx, orgId, id }) => B.update({ orgId, id, input: body(ctx) })),
  remove: guarded(({ orgId, id }) => B.remove({ orgId, id })),
  preview: guarded(({ ctx, orgId }) => B.preview({ orgId, input: body(ctx) })),
  send: guarded(({ orgId, id }) => B.start({ orgId, id })),
  schedule: guarded(({ ctx, orgId, id }) => B.schedule({ orgId, id, scheduledAt: body(ctx).scheduledAt })),
  pause: guarded(({ orgId, id }) => B.setStatus({ orgId, id, action: 'pause' })),
  resume: guarded(({ orgId, id }) => B.setStatus({ orgId, id, action: 'resume' })),
  cancel: guarded(({ orgId, id }) => B.setStatus({ orgId, id, action: 'cancel' })),
  recipients: guarded(({ ctx, orgId, id }) => B.listRecipients({ orgId, id, ...ctx.query })),
  savedViews: guarded(({ orgId, userId }) => B.savedViews({ orgId, userId })),
};
