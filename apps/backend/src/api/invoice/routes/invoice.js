'use strict';

const UID = 'api::invoice.invoice';
const authFalse = { auth: false };

module.exports = {
  type: 'content-api',
  routes: [
    { method: 'GET',    path: '/invoices/next-number',              handler: `${UID}.nextNumber`,    config: authFalse },
    { method: 'POST',   path: '/invoices/draft-from-text',         handler: `${UID}.draftFromText`, config: authFalse },
    { method: 'GET',    path: '/invoices',     handler: `${UID}.find`,    config: authFalse },
    { method: 'GET',    path: '/invoices/:id', handler: `${UID}.findOne`, config: authFalse },
    { method: 'POST',   path: '/invoices',     handler: `${UID}.create`,  config: authFalse },
    { method: 'PUT',    path: '/invoices/:id', handler: `${UID}.update`,  config: authFalse },
    { method: 'DELETE', path: '/invoices/:id', handler: `${UID}.delete`,  config: authFalse },
    { method: 'POST',   path: '/invoices/:id/duplicate',           handler: `${UID}.duplicate`,     config: authFalse },
    { method: 'POST',   path: '/invoices/:id/send',                handler: `${UID}.send`,          config: authFalse },
    { method: 'POST',   path: '/invoices/:id/payments',            handler: `${UID}.addPayment`,    config: authFalse },
    { method: 'DELETE', path: '/invoices/:id/payments/:paymentId', handler: `${UID}.removePayment`, config: authFalse },
  ],
};
