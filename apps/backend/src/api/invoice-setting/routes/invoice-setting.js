'use strict';

const UID = 'api::invoice-setting.invoice-setting';
const authFalse = { auth: false };

module.exports = {
  type: 'content-api',
  routes: [
    { method: 'GET', path: '/invoice-settings/me', handler: `${UID}.me`, config: authFalse },
    { method: 'PUT', path: '/invoice-settings/me', handler: `${UID}.saveMe`, config: authFalse },
    { method: 'GET', path: '/invoice-settings', handler: `${UID}.find`, config: authFalse },
    { method: 'GET', path: '/invoice-settings/:id', handler: `${UID}.findOne`, config: authFalse },
    { method: 'POST', path: '/invoice-settings', handler: `${UID}.create`, config: authFalse },
    { method: 'PUT', path: '/invoice-settings/:id', handler: `${UID}.update`, config: authFalse },
    { method: 'DELETE', path: '/invoice-settings/:id', handler: `${UID}.delete`, config: authFalse },
  ],
};
