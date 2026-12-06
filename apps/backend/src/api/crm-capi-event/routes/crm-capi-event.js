'use strict';

/**
 * Meta Conversions API lead-quality feedback (G21, SaaS only). Auth is the global jwt-auth user +
 * active org, checked in the controller; none of these routes is public.
 */
const UID = 'api::crm-capi-event.crm-capi-event';
const route = (method, path, handler) => ({ method, path, handler: `${UID}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    route('GET', '/crm-meta/capi', 'settings'),
    route('PUT', '/crm-meta/capi', 'saveSettings'),
    route('POST', '/crm-meta/capi/test', 'sendTest'),
    route('GET', '/crm-meta/capi/events', 'events'),
    route('POST', '/crm-meta/capi/events/:id/retry', 'retry'),
  ],
};
