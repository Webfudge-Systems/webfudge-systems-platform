'use strict';

const UID = 'api::invoice-customer.invoice-customer';
const authFalse = { auth: false };

module.exports = {
  type: 'content-api',
  routes: [
    { method: 'GET', path: '/invoice-customers', handler: `${UID}.find`, config: authFalse },
    { method: 'GET', path: '/invoice-customers/:id', handler: `${UID}.findOne`, config: authFalse },
    { method: 'POST', path: '/invoice-customers', handler: `${UID}.create`, config: authFalse },
    { method: 'PUT', path: '/invoice-customers/:id', handler: `${UID}.update`, config: authFalse },
    { method: 'DELETE', path: '/invoice-customers/:id', handler: `${UID}.delete`, config: authFalse },
  ],
};
