'use strict';

/** Connect C9 (SaaS only): chat-to-CRM actions + settings. Auth via global jwt-auth; roles + Grow RBAC checked in the controller. */
const C = 'api::connect.crm-sync';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/inbox/crm-sync/settings', 'getSettings'),
    r('PUT', '/inbox/crm-sync/settings', 'updateSettings'),
    r('GET', '/inbox/crm-sync/search', 'search'),
    r('POST', '/inbox/conversations/:id/crm/lead', 'createLead'),
    r('POST', '/inbox/conversations/:id/crm/deal', 'createDeal'),
    r('POST', '/inbox/conversations/:id/crm/link', 'link'),
  ],
};
