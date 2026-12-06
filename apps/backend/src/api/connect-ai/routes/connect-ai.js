'use strict';

/** Connect AI agent (C14, SaaS only, Business plan). Auth via the global jwt-auth middleware; roles + plan are checked in the controller. */
const C = 'api::connect-ai.connect-ai';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/connect-ai/status', 'status'),
    r('GET', '/connect-ai/settings', 'getSettings'),
    r('PUT', '/connect-ai/settings', 'saveSettings'),
    r('GET', '/connect-ai/usage', 'usage'),
    r('GET', '/connect-ai/sources', 'listSources'),
    r('POST', '/connect-ai/sources', 'createSource'),
    r('PUT', '/connect-ai/sources/:id', 'updateSource'),
    r('POST', '/connect-ai/sources/:id/resync', 'resyncSource'),
    r('DELETE', '/connect-ai/sources/:id', 'removeSource'),
    r('POST', '/connect-ai/test', 'test'),
    r('GET', '/connect-ai/conversations/:id', 'getConversation'),
    r('POST', '/connect-ai/conversations/:id/handler', 'setHandler'),
  ],
};
