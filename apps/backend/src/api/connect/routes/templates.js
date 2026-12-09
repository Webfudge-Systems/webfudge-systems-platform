'use strict';

/** Connect WhatsApp templates (C7, SaaS only). Auth via the global jwt-auth middleware; Manager+ manages, any agent lists/sends (checked in the controller). */
const C = 'api::connect.templates';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/connect-templates', 'list'),
    r('POST', '/connect-templates', 'create'),
    r('POST', '/connect-templates/sync', 'syncAll'),
    r('GET', '/connect-templates/:id', 'getOne'),
    r('PUT', '/connect-templates/:id', 'update'),
    r('DELETE', '/connect-templates/:id', 'remove'),
    r('POST', '/connect-templates/:id/submit', 'submit'),
    r('POST', '/connect-templates/:id/preview', 'preview'),
    r('POST', '/connect-templates/:id/send', 'send'),
  ],
};
