'use strict';

/** Connect consent + DPDP (C20, SaaS only, org Admin/Owner). Auth via the global jwt-auth middleware. */
const C = 'api::connect-consent.connect-consent';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/connect-consent/settings', 'getSettings'),
    r('PUT', '/connect-consent/settings', 'saveSettings'),
    r('GET', '/connect-consent/contacts', 'search'),
    r('GET', '/connect-consent/contacts/:id', 'getContact'),
    r('PUT', '/connect-consent/contacts/:id/consent', 'setConsent'),
    r('GET', '/connect-consent/contacts/:id/export', 'exportData'),
    r('DELETE', '/connect-consent/contacts/:id', 'deleteData'),
  ],
};
