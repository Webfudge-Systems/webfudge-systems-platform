'use strict';

// Data enrichment + duplicate scan (G25). Auth, org, RBAC and the plan feature are checked in the controller.
const route = (method, path, handler) => ({ method, path, handler: `crm-enrichment.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  routes: [
    route('POST', '/crm-enrichment/gstin/lookup', 'gstinLookup'),
    route('GET', '/crm-enrichment/duplicates', 'duplicates'),
    route('POST', '/crm-enrichment/duplicates/run', 'runDuplicates'),
    route('POST', '/crm-enrichment/duplicates/:groupId/dismiss', 'dismissDuplicate'),
    route('GET', '/crm-enrichment/lead/:id', 'show'),
    route('POST', '/crm-enrichment/lead/:id/run', 'run'),
    route('POST', '/crm-enrichment/lead/:id/apply', 'apply'),
    route('POST', '/crm-enrichment/lead/:id/dismiss', 'dismiss'),
  ],
};
