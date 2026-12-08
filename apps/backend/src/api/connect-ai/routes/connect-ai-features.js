'use strict';

/** Connect AI features (C15, SaaS only): writer, send time, summaries, sentiment. Auth via the global jwt-auth middleware; roles + plan checked in the controller. */
const C = 'api::connect-ai.features';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('POST', '/connect-ai/writer/generate', 'writerGenerate'),
    r('POST', '/connect-ai/send-time', 'sendTime'),
    r('GET', '/connect-ai/alerts', 'alerts'),
    r('GET', '/connect-ai/conversations/:id/summary', 'getSummary'),
    r('POST', '/connect-ai/conversations/:id/summary', 'makeSummary'),
    r('GET', '/connect-ai/conversations/:id/sentiment', 'getSentiment'),
    r('POST', '/connect-ai/conversations/:id/sentiment', 'analyzeSentiment'),
  ],
};
