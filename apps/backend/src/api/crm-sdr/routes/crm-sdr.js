'use strict';

// G12 AI SDR on WhatsApp. Auth, org, RBAC, plan and AI gates are checked in the controller.
const route = (method, path, handler) => ({ method, path, handler: `crm-sdr.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  routes: [
    route('GET', '/crm-sdr/settings', 'getSettings'),
    route('PUT', '/crm-sdr/settings', 'putSettings'),
    route('GET', '/crm-sdr/overview', 'overview'),
    route('GET', '/crm-sdr/leads/:id', 'leadView'),
    route('POST', '/crm-sdr/leads/:id/start', 'start'),
    route('POST', '/crm-sdr/runs/:id/approve', 'approve'),
    route('POST', '/crm-sdr/runs/:id/reject', 'reject'),
    route('POST', '/crm-sdr/runs/:id/stop', 'stop'),
  ],
};
