'use strict';

/**
 * Calendar sync (G9, SaaS only). Auth is checked inside the controller: user routes need the global
 * jwt-auth user + org; the OAuth callback is verified by its signed state.
 */
const UID = 'api::crm-calendar.crm-calendar';
const route = (method, path, handler) => ({ method, path, handler: `${UID}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    route('GET', '/crm-calendar/status', 'status'),
    route('POST', '/crm-calendar/connect', 'connect'),
    route('GET', '/crm-calendar/oauth/callback/:provider', 'oauthCallback'),
    route('PUT', '/crm-calendar/accounts/:id', 'updateAccount'),
    route('DELETE', '/crm-calendar/accounts/:id', 'disconnect'),
    route('POST', '/crm-calendar/sync', 'syncNow'),
    route('GET', '/crm-calendar/timeline', 'timeline'),
  ],
};
