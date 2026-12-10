'use strict';

/**
 * G9 calendar sync. SaaS only: every route is a 404 on the Internal deployment.
 *   GET    /crm-calendar/status                    → providers configured + my connected calendars
 *   POST   /crm-calendar/connect {provider}        → OAuth URL (signed state = org + user + provider)
 *   GET    /crm-calendar/oauth/callback/:provider  → provider redirects here; stores encrypted tokens
 *   PUT    /crm-calendar/accounts/:id              → my sync switches (push meetings, block busy time)
 *   DELETE /crm-calendar/accounts/:id              → disconnect my calendar
 *   POST   /crm-calendar/sync                      → sync my calendar now
 *   GET    /crm-calendar/timeline?leadCompanyId|contactId|dealId → meetings on a record + their calendar link
 */
const { isSaas } = require('../../../utils/platform');
const { requireModuleAccess } = require('../../../utils/rbac');
const { getOrgAccess } = require('../../../utils/saas-access');
const { PROVIDERS, emailConfig, missingConfig, signState, verifyState } = require('../../../utils/email-sync/config');
const { ProviderError } = require('../../../utils/email-sync/providers');
const { getAdapter } = require('../../../utils/calendar-sync/providers');
const svc = require('../../../utils/calendar-sync/service');

const intOrNull = (v) => (v != null && /^\d+$/.test(String(v)) ? Number(v) : null);

function guard(ctx) {
  if (!isSaas()) {
    ctx.status = 404;
    ctx.body = { data: null, error: { status: 404, name: 'NotFoundError', message: 'Not Found' } };
    return false;
  }
  if (!ctx.state.user) {
    ctx.unauthorized('Missing or invalid credentials');
    return false;
  }
  if (!ctx.state.orgId) {
    ctx.forbidden('No active organization');
    return false;
  }
  return true;
}

function fail(ctx, err) {
  if (err instanceof svc.CalendarError) {
    ctx.status = err.status;
    ctx.body = { data: null, error: { status: err.status, name: 'CalendarError', message: err.message, details: { code: err.code } } };
    return;
  }
  throw err;
}

function redirectToCrm(ctx, params) {
  const url = new URL(`${emailConfig().crmUrl}/settings/calendar`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  ctx.redirect(url.toString());
}

module.exports = {
  async status(ctx) {
    if (!guard(ctx)) return;
    const cfg = emailConfig();
    const accounts = await svc.listAccounts(strapi, { orgId: ctx.state.orgId, userId: ctx.state.user.id });
    ctx.body = {
      data: {
        providers: PROVIDERS.map((p) => ({ provider: p, configured: missingConfig(p, cfg).length === 0 })),
        accounts: accounts.map(svc.publicAccount),
      },
    };
  },

  async connect(ctx) {
    if (!guard(ctx)) return;
    const provider = String(ctx.request.body?.provider || '');
    if (!PROVIDERS.includes(provider)) return ctx.badRequest('provider must be google or microsoft');
    if (missingConfig(provider).length) {
      ctx.status = 503;
      ctx.body = { data: null, error: { status: 503, name: 'NotConfigured', message: 'Calendar sync is not set up for this provider on this server yet.', details: { code: 'CALENDAR_NOT_CONFIGURED' } } };
      return;
    }
    const state = signState({ o: ctx.state.orgId, u: ctx.state.user.id, p: provider, purpose: 'calendar' });
    ctx.body = { data: { url: getAdapter(provider).authUrl({ state }) } };
  },

  async oauthCallback(ctx) {
    if (!isSaas()) return guard(ctx);
    const provider = String(ctx.params.provider || '');
    if (!PROVIDERS.includes(provider)) return ctx.notFound();
    const q = ctx.query || {};
    if (q.error) return redirectToCrm(ctx, { calendar: q.error === 'access_denied' ? 'denied' : 'cancelled' });
    const state = verifyState(q.state);
    if (!state || state.purpose !== 'calendar' || state.p !== provider) return redirectToCrm(ctx, { calendar: 'expired' });
    if (missingConfig(provider).length) return redirectToCrm(ctx, { calendar: 'not_configured' });

    // The signed state names the org and user; the user must still be a member of that org with CRM access.
    const membership = await strapi.db.query('api::organization-user.organization-user').findOne({ where: { organization: state.o, user: state.u } });
    if (!membership) return redirectToCrm(ctx, { calendar: 'not_member' });
    const access = (await getOrgAccess(strapi, state.o))?.crm?.access;
    if (!access || access === 'none' || access === 'locked') return redirectToCrm(ctx, { calendar: 'no_access' });

    try {
      const tokens = await getAdapter(provider).exchangeCode({ code: String(q.code || '') });
      if (!tokens.email) return redirectToCrm(ctx, { calendar: 'exchange_failed' });
      await svc.saveAccount(strapi, { orgId: state.o, userId: state.u, provider, tokens });
    } catch (err) {
      strapi.log.warn(`[calendar-sync] oauth exchange failed (${provider}): ${err.message}`);
      return redirectToCrm(ctx, { calendar: err.code === 'NO_REFRESH_TOKEN' ? 'no_refresh' : 'exchange_failed' });
    }
    redirectToCrm(ctx, { calendar: 'connected' });
  },

  async updateAccount(ctx) {
    if (!guard(ctx)) return;
    const b = ctx.request.body?.data || ctx.request.body || {};
    const row = await svc.updateSettings(strapi, { orgId: ctx.state.orgId, userId: ctx.state.user.id, accountId: intOrNull(ctx.params.id), pushMeetings: b.pushMeetings, checkBusy: b.checkBusy });
    if (!row) return ctx.notFound();
    ctx.body = { data: svc.publicAccount(row) };
  },

  async disconnect(ctx) {
    if (!guard(ctx)) return;
    const ok = await svc.disconnectAccount(strapi, { orgId: ctx.state.orgId, userId: ctx.state.user.id, accountId: intOrNull(ctx.params.id) });
    if (!ok) return ctx.notFound();
    ctx.body = { data: { disconnected: true } };
  },

  async syncNow(ctx) {
    if (!guard(ctx)) return;
    const account = await svc.activeAccount(strapi, { orgId: ctx.state.orgId, userId: ctx.state.user.id, accountId: intOrNull(ctx.request.body?.accountId) });
    if (!account) return fail(ctx, new svc.CalendarError('Connect your Google or Outlook calendar first.', { status: 409, code: 'CALENDAR_NOT_CONNECTED' }));
    try {
      ctx.body = { data: await svc.syncAccount(strapi, { ...account, organization: ctx.state.orgId, user: ctx.state.user.id }) };
    } catch (err) {
      if (err instanceof ProviderError) {
        ctx.status = 502;
        ctx.body = { data: null, error: { status: 502, name: 'ProviderError', message: 'Your calendar provider did not answer. Try again in a minute.', details: { code: 'CALENDAR_PROVIDER_ERROR' } } };
        return;
      }
      return fail(ctx, err);
    }
  },

  async timeline(ctx) {
    if (!guard(ctx)) return;
    const q = ctx.query || {};
    const leadCompanyId = intOrNull(q.leadCompanyId);
    const contactId = intOrNull(q.contactId);
    const dealId = intOrNull(q.dealId);
    if (!leadCompanyId && !contactId && !dealId) return ctx.badRequest('Pass leadCompanyId, contactId or dealId.');
    // Same gate as the meetings list: you see a record's calendar items only if you may see its meetings.
    if (requireModuleAccess(ctx, 'crm', 'meetings', 'read')) return;
    ctx.body = { data: await svc.timeline(strapi, { orgId: ctx.state.orgId, leadCompanyId, contactId, dealId }) };
  },
};
