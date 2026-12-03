'use strict';

const { isSaas } = require('../../../utils/platform');
const { canManageOrganizationProfile } = require('../../../utils/rbac');
const C = require('../../../utils/connect-consent');

const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};
const intId = (v) => {
  const n = parseInt(String(v), 10);
  return Number.isNaN(n) || n <= 0 ? null : n;
};
function gateAdmin(ctx) {
  if (!isSaas()) return ctx.notFound('Not available'), false;
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials'), false;
  if (!ctx.state.orgId) return ctx.forbidden('No active organization'), false;
  if (!canManageOrganizationProfile(ctx)) return ctx.forbidden('Only organization admins can manage messaging consent'), false;
  return true;
}
/** Runs fn, mapping service errors (400/404) to HTTP responses. */
const guarded = (fn) => async (ctx) => {
  if (!gateAdmin(ctx)) return;
  try {
    await fn(ctx, { orgId: ctx.state.orgId, userId: ctx.state.user.id, contactId: intId(ctx.params.id) });
  } catch (e) {
    if (e.status === 400) return ctx.badRequest(e.message);
    if (e.status === 404) return ctx.notFound(e.message);
    throw e;
  }
};

module.exports = () => ({
  getSettings: guarded(async (ctx, { orgId }) => { ctx.body = { data: await C.getSettings(orgId) }; }),
  saveSettings: guarded(async (ctx, { orgId, userId }) => { ctx.body = { data: await C.saveSettings(orgId, body(ctx), userId) }; }),
  search: guarded(async (ctx, { orgId }) => { ctx.body = { data: await C.searchContacts(orgId, ctx.query.search) }; }),
  getContact: guarded(async (ctx, { orgId, contactId }) => {
    if (!contactId) return ctx.notFound('Contact not found');
    ctx.body = { data: { consent: await C.contactConsent(orgId, contactId) } };
  }),
  setConsent: guarded(async (ctx, { orgId, userId, contactId }) => {
    if (!contactId) return ctx.notFound('Contact not found');
    const b = body(ctx);
    if (!String(b.reason || '').trim()) return ctx.badRequest('A reason is required to change consent');
    await C.setConsent({ orgId, contactId, channelType: String(b.channelType || ''), status: b.status, source: 'manual', reason: b.reason, actorId: userId });
    ctx.body = { data: { consent: await C.contactConsent(orgId, contactId) } };
  }),
  exportData: guarded(async (ctx, { orgId, userId, contactId }) => {
    if (!contactId) return ctx.notFound('Contact not found');
    ctx.body = { data: await C.exportContactData(orgId, contactId, userId) };
  }),
  deleteData: guarded(async (ctx, { orgId, userId, contactId }) => {
    if (!contactId) return ctx.notFound('Contact not found');
    if (ctx.query.confirm !== 'yes') return ctx.badRequest('Pass confirm=yes to permanently delete this contact\'s messaging data');
    ctx.body = { data: await C.deleteContactData(orgId, contactId, userId) };
  }),
});
