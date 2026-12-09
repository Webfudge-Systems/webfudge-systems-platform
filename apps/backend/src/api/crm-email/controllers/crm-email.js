'use strict';

/**
 * G9 email sync. SaaS only: every route is a 404 on the Internal deployment.
 *   GET    /crm-email/status                  → providers configured + my connected mailboxes
 *   POST   /crm-email/connect {provider}      → OAuth URL (signed state = org + user + provider)
 *   GET    /crm-email/oauth/callback/:provider → provider redirects here; stores encrypted tokens
 *   DELETE /crm-email/accounts/:id            → disconnect my mailbox
 *   POST   /crm-email/sync                    → sync my mailbox now
 *   POST   /crm-email/send                    → send from my mailbox (merge fields, tracking)
 *   POST   /crm-email/preview                 → render subject/body with merge fields for a lead/contact
 *   GET    /crm-email/messages?leadCompanyId|contactId → emails on a record
 *   CRUD   /crm-email/templates               → shared templates
 *   GET    /email-track/o/:id.gif, /email-track/c/:id → public open pixel / click redirect
 */
const { isSaas } = require('../../../utils/platform');
const { canManageAppSettings } = require('../../../utils/rbac');
const { getOrgAccess } = require('../../../utils/saas-access');
const { PROVIDERS, emailConfig, missingConfig, signState, verifyState } = require('../../../utils/email-sync/config');
const { getAdapter, ProviderError } = require('../../../utils/email-sync/providers');
const { MERGE_FIELDS } = require('../../../utils/email-sync/merge');
const { PIXEL_GIF, TRACKING_ID_RE, verifyClick } = require('../../../utils/email-sync/tracking');
const svc = require('../../../utils/email-sync/service');

const LEAD_UID = 'api::lead-company.lead-company';
const CONTACT_UID = 'api::contact.contact';

function notFound(ctx) {
  ctx.status = 404;
  ctx.body = { data: null, error: { status: 404, name: 'NotFoundError', message: 'Not Found' } };
}

/** SaaS member of the active org. Returns false when it already responded. */
function guard(ctx) {
  if (!isSaas()) {
    notFound(ctx);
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
  if (err instanceof svc.EmailError) {
    ctx.status = err.status;
    ctx.body = { data: null, error: { status: err.status, name: 'EmailError', message: err.message, details: { code: err.code, ...(err.details || {}) } } };
    return;
  }
  throw err;
}

const intOrNull = (v) => (v != null && /^\d+$/.test(String(v)) ? Number(v) : null);

function redirectToCrm(ctx, params) {
  const url = new URL(`${emailConfig().crmUrl}/settings/email`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  ctx.redirect(url.toString());
}

const pickTemplate = (t) => ({ id: t.id, name: t.name, subject: t.subject || '', body: t.body || '', uses: t.uses || 0, author: t.author?.id ?? null, updatedAt: t.updatedAt });

module.exports = {
  async status(ctx) {
    if (!guard(ctx)) return;
    const cfg = emailConfig();
    const accounts = await svc.listAccounts(strapi, { orgId: ctx.state.orgId, userId: ctx.state.user.id });
    ctx.body = {
      data: {
        providers: PROVIDERS.map((p) => ({ provider: p, configured: missingConfig(p, cfg).length === 0 })),
        accounts: accounts.map(svc.publicAccount),
        mergeFields: MERGE_FIELDS,
      },
    };
  },

  async connect(ctx) {
    if (!guard(ctx)) return;
    const provider = String(ctx.request.body?.provider || '');
    if (!PROVIDERS.includes(provider)) return ctx.badRequest('provider must be google or microsoft');
    const missing = missingConfig(provider);
    if (missing.length) {
      ctx.status = 503;
      ctx.body = { data: null, error: { status: 503, name: 'NotConfigured', message: 'Email sync is not set up for this provider on this server yet.', details: { code: 'EMAIL_NOT_CONFIGURED' } } };
      return;
    }
    const state = signState({ o: ctx.state.orgId, u: ctx.state.user.id, p: provider });
    ctx.body = { data: { url: getAdapter(provider).authUrl({ state }) } };
  },

  async oauthCallback(ctx) {
    if (!isSaas()) return notFound(ctx);
    const provider = String(ctx.params.provider || '');
    if (!PROVIDERS.includes(provider)) return notFound(ctx);
    const q = ctx.query || {};
    if (q.error) return redirectToCrm(ctx, { email: q.error === 'access_denied' ? 'denied' : 'cancelled' });
    const state = verifyState(q.state);
    if (state?.purpose === 'connect-email') return ctx.redirect(await require('../../../utils/connect-email').completeOAuth({ provider, state, query: q })); // C12: shared-mailbox channel in Connect
    if (!state || state.p !== provider) return redirectToCrm(ctx, { email: 'expired' });
    if (missingConfig(provider).length) return redirectToCrm(ctx, { email: 'not_configured' });

    // The signed state names the org and user; the user must still be a member of that org.
    const membership = await strapi.db.query('api::organization-user.organization-user').findOne({ where: { organization: state.o, user: state.u } });
    if (!membership) return redirectToCrm(ctx, { email: 'not_member' });
    const access = (await getOrgAccess(strapi, state.o))?.crm?.access;
    if (!access || access === 'none' || access === 'locked') return redirectToCrm(ctx, { email: 'no_access' });

    try {
      const tokens = await getAdapter(provider).exchangeCode({ code: String(q.code || '') });
      if (!tokens.email) return redirectToCrm(ctx, { email: 'exchange_failed' });
      await svc.saveAccount(strapi, { orgId: state.o, userId: state.u, provider, tokens });
    } catch (err) {
      strapi.log.warn(`[email-sync] oauth exchange failed (${provider}): ${err.message}`);
      return redirectToCrm(ctx, { email: err.code === 'NO_REFRESH_TOKEN' ? 'no_refresh' : 'exchange_failed' });
    }
    redirectToCrm(ctx, { email: 'connected' });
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
    if (!account) return fail(ctx, new svc.EmailError('Connect your Gmail or Outlook account first.', { status: 409, code: 'EMAIL_NOT_CONNECTED' }));
    try {
      const r = await svc.syncAccount(strapi, { ...account, organization: ctx.state.orgId, user: ctx.state.user.id });
      ctx.body = { data: r };
    } catch (err) {
      if (err instanceof ProviderError) {
        ctx.status = err.authError ? 409 : 502;
        ctx.body = { data: null, error: { status: ctx.status, name: 'ProviderError', message: err.authError ? 'Your mailbox needs to be reconnected.' : `The mail provider returned an error: ${err.message}`, details: { code: err.authError ? 'EMAIL_RECONNECT' : 'EMAIL_PROVIDER_ERROR' } } };
        return;
      }
      return fail(ctx, err);
    }
  },

  async send(ctx) {
    if (!guard(ctx)) return;
    const b = ctx.request.body || {};
    try {
      const data = await svc.sendEmail(strapi, {
        orgId: ctx.state.orgId, userId: ctx.state.user.id, accountId: intOrNull(b.accountId),
        to: b.to, cc: b.cc, subject: b.subject, body: b.body, templateId: intOrNull(b.templateId),
        leadCompanyId: intOrNull(b.leadCompanyId), contactId: intOrNull(b.contactId), track: b.track !== false,
        inReplyToMessageId: intOrNull(b.inReplyToMessageId),
      });
      ctx.body = { data };
    } catch (err) {
      return fail(ctx, err);
    }
  },

  async preview(ctx) {
    if (!guard(ctx)) return;
    const b = ctx.request.body || {};
    try {
      let { subject, body } = b;
      if (b.templateId) {
        const [t] = await strapi.entityService.findMany(svc.TEMPLATE_UID, { filters: { id: intOrNull(b.templateId), organization: ctx.state.orgId }, limit: 1 });
        if (!t) return ctx.notFound();
        subject = subject ?? t.subject;
        body = body ?? t.body;
      }
      const mctx = await svc.mergeContext(strapi, { orgId: ctx.state.orgId, userId: ctx.state.user.id, leadCompanyId: intOrNull(b.leadCompanyId), contactId: intOrNull(b.contactId) });
      const r = svc.renderEmail({ subject, body }, mctx);
      ctx.body = { data: { subject: r.subject, body: r.text, unresolved: r.unresolved } };
    } catch (err) {
      return fail(ctx, err);
    }
  },

  async messages(ctx) {
    if (!guard(ctx)) return;
    const leadId = intOrNull(ctx.query.leadCompanyId);
    const contactId = intOrNull(ctx.query.contactId);
    if (!leadId === !contactId) return ctx.badRequest('Provide exactly one of leadCompanyId or contactId');
    const uid = leadId ? LEAD_UID : CONTACT_UID;
    const [record] = await strapi.entityService.findMany(uid, { filters: { id: leadId || contactId, organization: ctx.state.orgId }, fields: ['id'], limit: 1 });
    if (!record) return ctx.notFound();
    const rows = await strapi.entityService.findMany(svc.MESSAGE_UID, {
      filters: { organization: ctx.state.orgId, ...(leadId ? { leadCompany: leadId } : { contact: contactId }) },
      populate: { leadCompany: { fields: ['id'] }, contact: { fields: ['id'] }, user: { fields: ['id'] } },
      sort: { sentAt: 'DESC' }, limit: Math.min(Number(ctx.query.limit) || 50, 100),
    });
    ctx.body = { data: rows.map(svc.publicMessage) };
  },

  // ─── Templates (shared across the org) ─────────────────────────────────────

  async templates(ctx) {
    if (!guard(ctx)) return;
    const rows = await strapi.entityService.findMany(svc.TEMPLATE_UID, { filters: { organization: ctx.state.orgId }, populate: { author: { fields: ['id'] } }, sort: { name: 'ASC' }, limit: 200 });
    ctx.body = { data: rows.map(pickTemplate) };
  },

  async createTemplate(ctx) {
    if (!guard(ctx)) return;
    const { name, subject = '', body = '' } = ctx.request.body || {};
    if (!String(name || '').trim()) return ctx.badRequest('Template name is required');
    const row = await strapi.entityService.create(svc.TEMPLATE_UID, {
      data: { organization: ctx.state.orgId, author: ctx.state.user.id, name: String(name).trim().slice(0, 120), subject: String(subject).slice(0, 300), body: String(body).slice(0, 20000) },
    });
    ctx.body = { data: pickTemplate({ ...row, author: { id: ctx.state.user.id } }) };
  },

  async updateTemplate(ctx) {
    if (!guard(ctx)) return;
    const row = await ownTemplate(strapi, ctx);
    if (!row) return;
    const b = ctx.request.body || {};
    const data = {};
    if (b.name != null) {
      if (!String(b.name).trim()) return ctx.badRequest('Template name is required');
      data.name = String(b.name).trim().slice(0, 120);
    }
    if (b.subject != null) data.subject = String(b.subject).slice(0, 300);
    if (b.body != null) data.body = String(b.body).slice(0, 20000);
    const updated = await strapi.entityService.update(svc.TEMPLATE_UID, row.id, { data, populate: { author: { fields: ['id'] } } });
    ctx.body = { data: pickTemplate(updated) };
  },

  async deleteTemplate(ctx) {
    if (!guard(ctx)) return;
    const row = await ownTemplate(strapi, ctx);
    if (!row) return;
    await strapi.entityService.delete(svc.TEMPLATE_UID, row.id);
    ctx.body = { data: { deleted: true } };
  },

  // ─── Public tracking ───────────────────────────────────────────────────────

  async trackOpen(ctx) {
    if (!isSaas()) return notFound(ctx);
    const id = String(ctx.params.file || '').replace(/\.gif$/i, '');
    if (TRACKING_ID_RE.test(id)) {
      try {
        await svc.recordTrackingEvent(strapi, id, 'open');
      } catch (err) {
        strapi.log.warn(`[email-sync] open tracking failed: ${err.message}`);
      }
    }
    // Always answer with the pixel so an unknown id reveals nothing.
    ctx.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    ctx.type = 'image/gif';
    ctx.body = PIXEL_GIF;
  },

  async trackClick(ctx) {
    if (!isSaas()) return notFound(ctx);
    const url = verifyClick(ctx.params.id, ctx.query.u, ctx.query.s);
    if (!url) {
      ctx.status = 400;
      ctx.body = 'Invalid link';
      return;
    }
    try {
      await svc.recordTrackingEvent(strapi, ctx.params.id, 'click', { url });
    } catch (err) {
      strapi.log.warn(`[email-sync] click tracking failed: ${err.message}`);
    }
    ctx.set('Cache-Control', 'no-store');
    ctx.redirect(url);
  },
};

/** Template of the active org that the caller created, or any when they manage CRM settings. Responds and returns null otherwise. */
async function ownTemplate(strapi, ctx) {
  const [row] = await strapi.entityService.findMany(svc.TEMPLATE_UID, { filters: { id: intOrNull(ctx.params.id), organization: ctx.state.orgId }, populate: { author: { fields: ['id'] } }, limit: 1 });
  if (!row) {
    ctx.notFound();
    return null;
  }
  if (row.author?.id !== ctx.state.user.id && !canManageAppSettings(ctx)) {
    ctx.forbidden('Only the creator or a settings manager can change this template');
    return null;
  }
  return row;
}
