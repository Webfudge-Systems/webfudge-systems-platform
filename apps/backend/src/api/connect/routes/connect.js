'use strict';

/** Connect (C2, SaaS only). Auth via the global jwt-auth middleware; org + app access checked in the controller / app-access. */
const C = 'api::connect.connect';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/channels', 'listChannels'),
    r('POST', '/channels', 'createChannel'),
    r('GET', '/channels/:id', 'getChannel'),
    r('PUT', '/channels/:id', 'updateChannel'),
    r('DELETE', '/channels/:id', 'removeChannel'),
    r('GET', '/conversations', 'listConversations'),
    r('GET', '/conversations/stream', 'stream'),
    r('GET', '/conversations/:id', 'getConversation'),
    r('PUT', '/conversations/:id/assign', 'assignConversation'),
    r('PUT', '/conversations/:id/status', 'setConversationStatus'),
    r('PUT', '/conversations/:id/tags', 'setConversationTags'),
    r('POST', '/conversations/:id/read', 'markRead'),
    r('GET', '/conversations/:id/messages', 'listMessages'),
    r('POST', '/conversations/:id/messages', 'sendMessage'),
  ],
};
