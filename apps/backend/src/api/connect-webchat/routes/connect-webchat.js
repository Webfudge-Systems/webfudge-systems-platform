'use strict';

/** Connect website chat (C11, SaaS only). /public/* is for site visitors (no login); the rest is admin settings (JWT + org). */
const C = 'api::connect-webchat.connect-webchat';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/connect-webchat/public/config', 'config'),
    r('POST', '/connect-webchat/public/session', 'session'),
    r('GET', '/connect-webchat/public/messages', 'poll'),
    r('POST', '/connect-webchat/public/messages', 'send'),
    r('GET', '/connect-webchat/public/stream', 'stream'),
    r('GET', '/connect-webchat/widgets', 'list'),
    r('POST', '/connect-webchat/widgets', 'create'),
    r('PUT', '/connect-webchat/widgets/:id', 'update'),
    r('POST', '/connect-webchat/widgets/:id/rotate-key', 'rotate'),
  ],
};
