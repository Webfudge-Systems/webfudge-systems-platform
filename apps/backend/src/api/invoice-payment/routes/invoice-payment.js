'use strict';

const UID = 'api::invoice-payment.invoice-payment';
const authFalse = { auth: false };

module.exports = {
  type: 'content-api',
  routes: [
    { method: 'GET', path: '/invoice-payments', handler: `${UID}.find`, config: authFalse },
    { method: 'GET', path: '/invoice-payments/:id', handler: `${UID}.findOne`, config: authFalse },
  ],
};
