'use strict';

/** Connect e-mail channels (C12, SaaS only). /inbound is public (per-channel URL secret); the rest is JWT + org, Admin/Owner (status/list: any Connect member). */
const C = 'api::connect-email.connect-email';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('POST', '/connect-email/inbound/:channelId/:secret', 'inbound'),
    r('GET', '/connect-email/status', 'status'),
    r('GET', '/connect-email/channels', 'list'),
    r('POST', '/connect-email/oauth/start', 'oauthStart'),
    r('POST', '/connect-email/forwarding', 'forwarding'),
    r('POST', '/connect-email/channels/:id/rotate-secret', 'rotateSecret'),
    r('POST', '/connect-email/channels/:id/sync', 'sync'),
  ],
};
