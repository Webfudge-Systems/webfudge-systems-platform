'use strict';

/** Grow G8 (SaaS only): the WhatsApp thread on a lead / contact / deal record. Auth via the global jwt-auth; Grow RBAC checked in the controller. */
const C = 'api::crm-whatsapp.crm-whatsapp';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/crm-whatsapp/thread', 'thread'),
    r('POST', '/crm-whatsapp/send', 'send'),
  ],
};
