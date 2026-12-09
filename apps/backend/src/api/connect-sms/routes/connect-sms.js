'use strict';

/** Connect SMS channels (C12, SaaS only). /webhook is public (per-channel URL secret); the rest is JWT + org, Admin/Owner (status/list: any Connect member). */
const C = 'api::connect-sms.connect-sms';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('POST', '/connect-sms/webhook/:channelId/:secret', 'webhook'),
    r('GET', '/connect-sms/webhook/:channelId/:secret', 'webhook'),
    r('GET', '/connect-sms/status', 'status'),
    r('GET', '/connect-sms/channels', 'list'),
    r('POST', '/connect-sms/channels', 'connect'),
    r('POST', '/connect-sms/channels/:id/rotate-secret', 'rotateSecret'),
    r('GET', '/connect-sms/channels/:id/templates', 'templates'),
    r('POST', '/connect-sms/channels/:id/templates', 'addTemplate'),
    r('DELETE', '/connect-sms/channels/:id/templates/:tid', 'removeTemplate'),
  ],
};
