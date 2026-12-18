'use strict';

const UID = 'api::invoice-recurring.invoice-recurring';
const authFalse = { auth: false };

module.exports = {
  type: 'content-api',
  routes: [
    { method: 'POST', path: '/invoice-recurrings/run-due', handler: `${UID}.runDue`, config: authFalse },
    { method: 'GET', path: '/invoice-recurrings', handler: `${UID}.find`, config: authFalse },
    { method: 'GET', path: '/invoice-recurrings/:id', handler: `${UID}.findOne`, config: authFalse },
    { method: 'POST', path: '/invoice-recurrings', handler: `${UID}.create`, config: authFalse },
    { method: 'PUT', path: '/invoice-recurrings/:id', handler: `${UID}.update`, config: authFalse },
    { method: 'DELETE', path: '/invoice-recurrings/:id', handler: `${UID}.delete`, config: authFalse },
  ],
};
