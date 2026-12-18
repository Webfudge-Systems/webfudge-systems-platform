'use strict';

const UID = 'api::invoice-setting.invoice-setting';
const authFalse = { auth: false };

module.exports = {
  type: 'content-api',
  routes: [
    { method: 'GET', path: '/invoice-settings/me', handler: `${UID}.me`, config: authFalse },
    { method: 'PUT', path: '/invoice-settings/me', handler: `${UID}.saveMe`, config: authFalse },
  ],
};
