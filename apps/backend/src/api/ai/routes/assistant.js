'use strict';

// Fudge Nexa assistant. Auth, org and the AI_ENABLED / SaaS gate are checked in the controller.
const route = (method, path, handler) => ({
  method,
  path,
  handler: `assistant.${handler}`,
  config: { auth: false, policies: [], middlewares: [] },
});

module.exports = {
  routes: [
    route('POST', '/ai/assistant/chat', 'chat'),
    route('GET', '/ai/assistant/conversations', 'conversations'),
    route('DELETE', '/ai/assistant/conversations', 'deleteAll'),
    route('GET', '/ai/assistant/conversations/:id', 'conversation'),
    route('DELETE', '/ai/assistant/conversations/:id', 'deleteConversation'),
    route('GET', '/ai/assistant/meter', 'meter'),
    route('GET', '/ai/assistant/suggestions', 'suggestions'),
  ],
};
