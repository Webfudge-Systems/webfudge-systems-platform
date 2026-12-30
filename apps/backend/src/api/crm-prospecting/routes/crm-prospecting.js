'use strict';

// Find leads. Auth, org, on/off switch, RBAC and the plan feature are checked in the controller.
const route = (method, path, handler) => ({ method, path, handler: `crm-prospecting.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  routes: [
    route('GET', '/crm-prospecting/status', 'status'),
    route('GET', '/crm-prospecting/prospects', 'list'),
    route('POST', '/crm-prospecting/search', 'search'),
    route('POST', '/crm-prospecting/credits/checkout', 'checkout'),
    route('POST', '/crm-prospecting/prospects/add', 'add'),
    route('POST', '/crm-prospecting/prospects/:id/contact', 'contact'),
    route('POST', '/crm-prospecting/prospects/:id/dismiss', 'dismiss'),
    route('POST', '/crm-prospecting/prospects/:id/remove-person', 'removePerson'),
  ],
};
