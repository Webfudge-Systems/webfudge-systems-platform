'use strict';

const UID = 'api::invoice-item.invoice-item';
const authFalse = { auth: false };

module.exports = {
  type: 'content-api',
  routes: [
    { method: 'GET', path: '/invoice-items', handler: `${UID}.find`, config: authFalse },
    { method: 'GET', path: '/invoice-items/:id', handler: `${UID}.findOne`, config: authFalse },
    { method: 'POST', path: '/invoice-items', handler: `${UID}.create`, config: authFalse },
    { method: 'PUT', path: '/invoice-items/:id', handler: `${UID}.update`, config: authFalse },
    { method: 'DELETE', path: '/invoice-items/:id', handler: `${UID}.delete`, config: authFalse },
  ],
};
