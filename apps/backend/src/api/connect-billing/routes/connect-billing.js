'use strict';

/** Connect billing + prepaid wallet (C18, SaaS only, org Admin/Owner). Auth via the global jwt-auth middleware. */
const C = 'api::connect-billing.connect-billing';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/connect-billing/overview', 'overview'),
    r('GET', '/connect-billing/transactions', 'transactions'),
    r('GET', '/connect-billing/statement', 'statement'),
    r('PUT', '/connect-billing/settings', 'saveSettings'),
    r('POST', '/connect-billing/topups', 'createTopup'),
    r('POST', '/connect-billing/topups/verify', 'verifyTopup'),
  ],
};
