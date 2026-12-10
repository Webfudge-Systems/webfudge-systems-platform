'use strict';

/**
 * Connect commerce (C16). Auth: global jwt-auth + app-access ('connect-commerce' = connect app).
 * Sending products / carts / payment requests and reading orders: any Connect role (inbox area).
 * Catalog edits and Grow sync: Manager+ (templates area). Settings: Admin/Owner (settings area).
 * Every service call receives ctx.state.orgId.
 */
const { isSaas } = require('../../../utils/platform');
const { connectCan } = require('../../../utils/connect-roles');
const X = require('../../../utils/connect-inbox-ext');
const C = require('../../../utils/connect-commerce');

const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};
const intId = (v) => {
  const n = parseInt(String(v), 10);
  return Number.isNaN(n) || n <= 0 ? null : n;
};

const guarded = (area, fn) => async (ctx) => {
  if (!isSaas()) return ctx.notFound('Not available');
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
  if (!ctx.state.orgId) return ctx.forbidden('No active organization');
  const role = await X.resolveRole(ctx);
  if (area && !connectCan(role, area)) return ctx.forbidden(`Requires ${area} access`);
  try {
    await fn(ctx, ctx.state.orgId);
  } catch (e) {
    if (!e.status) throw e;
    ctx.status = e.status;
    ctx.body = { data: null, error: { status: e.status, name: e.status === 400 ? 'ValidationError' : 'ApplicationError', message: e.message, details: { code: e.code, ...(e.expiresAt ? { expiresAt: e.expiresAt } : {}) } } };
  }
};
const id404 = (ctx) => { const id = intId(ctx.params.id); if (!id) ctx.notFound('Not found'); return id; };

module.exports = {
  getSettings: guarded(null, async (ctx, orgId) => { ctx.body = { data: { ...(await C.getSettings(orgId)), providers: Object.keys(C.payments.PROVIDERS), mode: process.env.NODE_ENV === 'test' || process.env.CONNECT_PAYMENTS_TRANSPORT === 'mock' ? 'mock' : 'live' } }; }),
  saveSettings: guarded('settings', async (ctx, orgId) => { ctx.body = { data: await C.saveSettings(orgId, body(ctx)) }; }),
  listItems: guarded(null, async (ctx, orgId) => { ctx.body = { data: await C.listItems(orgId, { activeOnly: ctx.query.active === 'true' }) }; }),
  createItem: guarded('templates', async (ctx, orgId) => { ctx.status = 201; ctx.body = { data: await C.saveItem(orgId, null, body(ctx)) }; }),
  updateItem: guarded('templates', async (ctx, orgId) => { const id = id404(ctx); if (id) ctx.body = { data: await C.saveItem(orgId, id, body(ctx)) }; }),
  removeItem: guarded('templates', async (ctx, orgId) => { const id = id404(ctx); if (id) ctx.body = { data: await C.removeItem(orgId, id) }; }),
  syncGrow: guarded('templates', async (ctx, orgId) => { ctx.body = { data: await C.syncFromGrow(orgId) }; }),
  pushCatalog: guarded('templates', async (ctx, orgId) => { ctx.body = { data: await C.pushCatalog(orgId) }; }),

  listOrders: guarded(null, async (ctx, orgId) => { ctx.body = { data: await C.listOrders(orgId, { conversationId: intId(ctx.query.conversationId), status: ctx.query.status || undefined }) }; }),
  getOrder: guarded(null, async (ctx, orgId) => { const id = id404(ctx); if (id) ctx.body = { data: await C.getOrder(orgId, id) }; }),
  createOrder: guarded('inbox', async (ctx, orgId) => {
    const b = body(ctx);
    const conversationId = intId(b.conversationId);
    if (!conversationId) return ctx.badRequest('conversationId is required');
    ctx.status = 201;
    ctx.body = { data: await C.createCart({ orgId, conversationId, userId: ctx.state.user.id, items: b.items, note: b.note, invoiceId: b.invoiceId }) };
  }),
  updateOrder: guarded('inbox', async (ctx, orgId) => { const id = id404(ctx); if (id) ctx.body = { data: await C.updateCart({ orgId, orderId: id, items: body(ctx).items, note: body(ctx).note }) }; }),
  cancelOrder: guarded('inbox', async (ctx, orgId) => { const id = id404(ctx); if (id) ctx.body = { data: await C.cancelOrder({ orgId, orderId: id }) }; }),
  sendSummary: guarded('inbox', async (ctx, orgId) => { const id = id404(ctx); if (id) ctx.body = { data: await C.sendCartSummary({ orgId, orderId: id, userId: ctx.state.user.id }) }; }),
  requestPayment: guarded('inbox', async (ctx, orgId) => { const id = id404(ctx); if (id) ctx.body = { data: await C.requestPayment({ orgId, orderId: id, userId: ctx.state.user.id }) }; }),
  sendProducts: guarded('inbox', async (ctx, orgId) => {
    const id = id404(ctx);
    if (id) ctx.body = { data: await C.sendProducts({ orgId, conversationId: id, userId: ctx.state.user.id, retailerIds: body(ctx).retailerIds, body: body(ctx).body }) };
  }),

  /** Public: the provider signature is the credential. Wrong signature / unknown provider = bare 404. */
  async paymentWebhook(ctx) {
    if (!isSaas()) return ctx.notFound();
    const r = await C.handlePaymentWebhook({
      providerName: ctx.params.provider, rawBody: ctx.request.body?.[Symbol.for('unparsedBody')],
      headers: { 'x-razorpay-signature': ctx.get('x-razorpay-signature'), 'x-mock-signature': ctx.get('x-mock-signature') }, body: ctx.request.body,
    });
    ctx.status = r.status;
    ctx.body = r.body;
  },
};
