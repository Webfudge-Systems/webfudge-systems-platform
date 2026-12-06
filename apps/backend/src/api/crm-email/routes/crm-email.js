'use strict';

/**
 * Email sync, send, tracking and templates (G9, SaaS only). Auth is checked inside the controller:
 * user routes need the global jwt-auth user + org; the OAuth callback is verified by its signed
 * state and the tracking pixel / click redirect by the message's random tracking id (+ link signature).
 */
const UID = 'api::crm-email.crm-email';
const route = (method, path, handler) => ({ method, path, handler: `${UID}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    route('GET', '/crm-email/status', 'status'),
    route('POST', '/crm-email/connect', 'connect'),
    route('GET', '/crm-email/oauth/callback/:provider', 'oauthCallback'),
    route('DELETE', '/crm-email/accounts/:id', 'disconnect'),
    route('POST', '/crm-email/sync', 'syncNow'),
    route('POST', '/crm-email/send', 'send'),
    route('POST', '/crm-email/preview', 'preview'),
    route('GET', '/crm-email/messages', 'messages'),
    route('GET', '/crm-email/templates', 'templates'),
    route('POST', '/crm-email/templates', 'createTemplate'),
    route('PUT', '/crm-email/templates/:id', 'updateTemplate'),
    route('DELETE', '/crm-email/templates/:id', 'deleteTemplate'),
    route('GET', '/email-track/o/:file', 'trackOpen'),
    route('GET', '/email-track/c/:id', 'trackClick'),
  ],
};
