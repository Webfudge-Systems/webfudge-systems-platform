'use strict';

/** P6 workflows + event bus API (SaaS only). Auth via the global jwt-auth middleware; org + role checks are in the controller. */
const C = 'api::workflow.workflow';
const authFalse = { auth: false };
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: authFalse });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/workflows', 'list'),
    r('POST', '/workflows', 'create'),
    r('GET', '/workflows/meta', 'meta'),
    r('POST', '/workflows/generate', 'generate'),
    r('POST', '/workflows/test', 'test'),
    r('GET', '/workflows/runs', 'listRuns'),
    r('GET', '/workflows/runs/:runId', 'getRun'),
    r('POST', '/workflows/runs/:runId/retry', 'retry'),
    r('GET', '/workflows/:id', 'findOne'),
    r('PUT', '/workflows/:id', 'update'),
    r('DELETE', '/workflows/:id', 'archive'),
    r('POST', '/workflows/:id/activate', 'activate'),
    r('POST', '/workflows/:id/deactivate', 'deactivate'),
  ],
};
