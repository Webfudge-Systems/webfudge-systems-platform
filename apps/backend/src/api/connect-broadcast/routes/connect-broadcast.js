'use strict';

/** Connect broadcasts (C8, SaaS only). Auth via the global jwt-auth middleware; Manager+ is checked in the controller. */
const C = 'api::connect-broadcast.connect-broadcast';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/connect-broadcasts', 'list'),
    r('POST', '/connect-broadcasts', 'create'),
    r('POST', '/connect-broadcasts/preview', 'preview'),
    r('GET', '/connect-broadcasts/saved-views', 'savedViews'),
    r('GET', '/connect-broadcasts/:id', 'get'),
    r('PUT', '/connect-broadcasts/:id', 'update'),
    r('DELETE', '/connect-broadcasts/:id', 'remove'),
    r('POST', '/connect-broadcasts/:id/send', 'send'),
    r('POST', '/connect-broadcasts/:id/schedule', 'schedule'),
    r('POST', '/connect-broadcasts/:id/pause', 'pause'),
    r('POST', '/connect-broadcasts/:id/resume', 'resume'),
    r('POST', '/connect-broadcasts/:id/cancel', 'cancel'),
    r('GET', '/connect-broadcasts/:id/recipients', 'recipients'),
  ],
};
