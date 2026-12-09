'use strict';

/** Connect WhatsApp (C5, SaaS only). The Gupshup callback is public: it validates the per-channel URL secret (+ optional HMAC) itself. */
const C = 'api::connect-whatsapp.connect-whatsapp';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('POST', '/connect-whatsapp/webhook/:channelId/:secret', 'webhook'),
    r('GET', '/connect-whatsapp/webhook/:channelId/:secret', 'ping'),
  ],
};
