'use strict';

/** Connect Instagram + Messenger (C10, SaaS only). /webhook is public (verify token + X-Hub-Signature-256); the rest is JWT + org, Admin/Owner. */
const C = 'api::connect-meta.connect-meta';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/connect-meta/webhook', 'webhookVerify'),
    r('POST', '/connect-meta/webhook', 'webhookReceive'),
    r('GET', '/connect-meta/status', 'status'),
    r('POST', '/connect-meta/oauth/start', 'oauthStart'),
    r('POST', '/connect-meta/oauth/complete', 'oauthComplete'),
    r('POST', '/connect-meta/channels', 'connect'),
    r('GET', '/connect-meta/conversations/:id/window', 'window'),
    r('POST', '/connect-meta/merge', 'merge'),
  ],
};
