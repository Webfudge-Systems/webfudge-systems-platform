'use strict';

/** G24 ad-to-revenue attribution. Auth via the global jwt-auth middleware; every route is team-only. */
const C = 'api::crm-ad-attribution.crm-ad-attribution';
const authFalse = { auth: false };

module.exports = {
  type: 'content-api',
  routes: [
    { method: 'GET', path: '/crm-ad-attribution/report', handler: `${C}.report`, config: authFalse },
    { method: 'GET', path: '/crm-ad-attribution/spend', handler: `${C}.listSpend`, config: authFalse },
    { method: 'POST', path: '/crm-ad-attribution/spend', handler: `${C}.addSpend`, config: authFalse },
    { method: 'POST', path: '/crm-ad-attribution/spend/import', handler: `${C}.importCsv`, config: authFalse },
    { method: 'DELETE', path: '/crm-ad-attribution/spend/:id', handler: `${C}.removeSpend`, config: authFalse },
    { method: 'GET', path: '/crm-ad-attribution/adapters', handler: `${C}.adapters`, config: authFalse },
    { method: 'POST', path: '/crm-ad-attribution/sync', handler: `${C}.sync`, config: authFalse },
  ],
};
