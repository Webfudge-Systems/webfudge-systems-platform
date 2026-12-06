'use strict';

/** Connect chatbot flows (C13, SaaS only). Auth via the global jwt-auth middleware; role checked in the controller. */
const C = 'api::connect-flow.connect-flow';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/connect-flow/templates', 'templates'),
    r('GET', '/connect-flow/fields', 'fields'),
    r('GET', '/connect-flow/flows', 'list'),
    r('POST', '/connect-flow/flows', 'create'),
    r('POST', '/connect-flow/test', 'test'),
    r('POST', '/connect-flow/validate', 'validate'),
    r('GET', '/connect-flow/flows/:id', 'get'),
    r('PUT', '/connect-flow/flows/:id', 'update'),
    r('DELETE', '/connect-flow/flows/:id', 'remove'),
    r('POST', '/connect-flow/flows/:id/publish', 'publish'),
    r('POST', '/connect-flow/flows/:id/unpublish', 'unpublish'),
    r('GET', '/connect-flow/flows/:id/sessions', 'sessions'),
  ],
};
