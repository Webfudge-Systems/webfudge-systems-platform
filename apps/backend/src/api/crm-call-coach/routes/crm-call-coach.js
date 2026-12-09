'use strict';

/** AI call coach (G18, SaaS only). All routes need a signed-in user + org; checked in the controller. */
const UID = 'api::crm-call-coach.crm-call-coach';
const route = (method, path, handler) => ({ method, path, handler: `${UID}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    route('GET', '/crm-call-coach/status', 'status'),
    route('GET', '/crm-call-coach/calls/:id', 'getCall'),
    route('POST', '/crm-call-coach/calls/:id/analyze', 'analyzeCall'),
    route('POST', '/crm-call-coach/meetings/:id/analyze', 'analyzeMeeting'),
  ],
};
