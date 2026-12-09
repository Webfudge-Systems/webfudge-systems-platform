'use strict';

/** Connect WhatsApp (C5, SaaS only). The Gupshup callback is public: it validates the per-channel URL secret (+ optional HMAC) itself. */
const C = 'api::connect-whatsapp.connect-whatsapp';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });
// C4 onboarding routes below need a user session (global jwt-auth); only the two webhook routes are public.

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/connect-whatsapp/status', 'status'),
    r('POST', '/connect-whatsapp/validate', 'validate'),
    r('POST', '/connect-whatsapp/channels', 'connect'),
    r('POST', '/connect-whatsapp/channels/:id/check', 'check'),
    r('POST', '/connect-whatsapp/channels/:id/disconnect', 'disconnect'),
    r('POST', '/connect-whatsapp/channels/:id/reconnect', 'reconnect'),
    r('POST', '/connect-whatsapp/channels/:id/rotate-secret', 'rotateSecret'),
    r('GET', '/connect-whatsapp/channels/:id/webhook', 'webhookInfo'),
    r('POST', '/connect-whatsapp/webhook/:channelId/:secret', 'webhook'),
    r('GET', '/connect-whatsapp/webhook/:channelId/:secret', 'ping'),
  ],
};
