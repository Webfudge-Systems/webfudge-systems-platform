'use strict';

/** Connect inbox (C6, SaaS only). Auth via the global jwt-auth middleware; roles are checked in the controller. */
const C = 'api::connect.inbox';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/inbox/counts', 'counts'),
    r('GET', '/inbox/agents', 'agents'),
    r('GET', '/inbox/settings', 'getSettings'),
    r('PUT', '/inbox/settings', 'updateSettings'),
    r('GET', '/inbox/canned', 'listCanned'),
    r('POST', '/inbox/canned', 'createCanned'),
    r('PUT', '/inbox/canned/:id', 'updateCanned'),
    r('DELETE', '/inbox/canned/:id', 'removeCanned'),
    r('GET', '/inbox/conversations/:id/notes', 'listNotes'),
    r('POST', '/inbox/conversations/:id/notes', 'createNote'),
    r('GET', '/inbox/conversations/:id/context', 'context'),
    r('POST', '/inbox/conversations/:id/render-canned', 'renderCanned'),
    r('GET', '/inbox/conversations/:id/presence', 'getPresence'),
    r('POST', '/inbox/conversations/:id/presence', 'setPresence'),
  ],
};
