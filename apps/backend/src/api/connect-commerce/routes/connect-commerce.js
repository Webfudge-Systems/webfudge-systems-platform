'use strict';

/** Connect commerce (C16, SaaS only). Only the payment webhook is public: it verifies the provider signature itself. */
const C = 'api::connect-commerce.connect-commerce';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/connect-commerce/settings', 'getSettings'),
    r('PUT', '/connect-commerce/settings', 'saveSettings'),
    r('GET', '/connect-commerce/catalog', 'listItems'),
    r('POST', '/connect-commerce/catalog', 'createItem'),
    r('POST', '/connect-commerce/catalog/sync-grow', 'syncGrow'),
    r('POST', '/connect-commerce/catalog/push', 'pushCatalog'),
    r('PUT', '/connect-commerce/catalog/:id', 'updateItem'),
    r('DELETE', '/connect-commerce/catalog/:id', 'removeItem'),
    r('GET', '/connect-commerce/orders', 'listOrders'),
    r('POST', '/connect-commerce/orders', 'createOrder'),
    r('GET', '/connect-commerce/orders/:id', 'getOrder'),
    r('PUT', '/connect-commerce/orders/:id', 'updateOrder'),
    r('POST', '/connect-commerce/orders/:id/cancel', 'cancelOrder'),
    r('POST', '/connect-commerce/orders/:id/send-summary', 'sendSummary'),
    r('POST', '/connect-commerce/orders/:id/request-payment', 'requestPayment'),
    r('POST', '/connect-commerce/conversations/:id/send-products', 'sendProducts'),
    r('POST', '/connect-commerce/payments/webhook/:provider', 'paymentWebhook'),
  ],
};
