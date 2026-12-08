'use strict';

/**
 * Built-in calling (G17, SaaS only). Auth is checked inside the controller: user routes need the global
 * jwt-auth user + org; the provider webhook is verified by the per-org secret in its URL (+ provider account check).
 */
const UID = 'api::crm-calling.crm-calling';
const route = (method, path, handler) => ({ method, path, handler: `${UID}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    route('GET', '/crm-calling/settings', 'settings'),
    route('PUT', '/crm-calling/settings', 'saveSettings'),
    route('PUT', '/crm-calling/agents', 'saveAgent'),
    route('POST', '/crm-calling/call', 'call'),
    route('GET', '/crm-calling/calls', 'calls'),
    route('GET', '/crm-calling/calls/:id', 'getCall'),
    route('PUT', '/crm-calling/calls/:id', 'saveOutcome'),
    route('GET', '/crm-calling/stats', 'stats'),
    route('POST', '/crm-calling/dnc', 'dnc'),
    route('POST', '/crm-calling/webhook/:provider/:token', 'webhook'),
    route('GET', '/crm-calling/webhook/:provider/:token', 'webhook'),
  ],
};
