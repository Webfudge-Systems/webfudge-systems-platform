'use strict';

/**
 * Fudge Nexa assistant (step 1, read only). Spec: docs/FUDGE_AI_ASSISTANT_SPEC.md
 *   POST   /api/ai/assistant/chat                 { conversationId?, message, language? }
 *   GET    /api/ai/assistant/conversations        the user's chats
 *   GET    /api/ai/assistant/conversations/:id    one chat (owner only)
 *   DELETE /api/ai/assistant/conversations/:id    delete one chat
 *   DELETE /api/ai/assistant/conversations        delete all of the user's chats
 *   GET    /api/ai/assistant/meter                day / week / month usage and limits
 *   GET    /api/ai/assistant/suggestions          starter questions for what the user may use
 */

const ai = require('../../../utils/ai');
const assistant = require('../../../utils/ai/assistant');

/** Wraps a handler: auth, org and the AI_ENABLED / SaaS gate, then the AI error mapping. */
const guarded = (fn) => async (ctx) => {
  if (!ai.requireAiEnabled(ctx)) return ctx.body;
  try {
    const data = await fn(ctx);
    ctx.body = { data };
    return ctx.body;
  } catch (err) {
    return ai.sendAiError(ctx, err);
  }
};

module.exports = {
  chat: guarded((ctx) => assistant.chat(strapi, ctx, ctx.request.body || {})),
  conversations: guarded((ctx) => assistant.listConversations(strapi, ctx)),
  conversation: guarded((ctx) => assistant.getConversation(strapi, ctx, ctx.params.id)),
  deleteConversation: guarded(async (ctx) => {
    await assistant.deleteConversation(strapi, ctx, ctx.params.id);
    return { deleted: 1 };
  }),
  deleteAll: guarded(async (ctx) => ({ deleted: await assistant.deleteAllConversations(strapi, ctx) })),
  meter: guarded((ctx) => assistant.meter(strapi, ctx)),
  suggestions: guarded(async (ctx) => ({ suggestions: await assistant.suggestions(strapi, ctx) })),
};
