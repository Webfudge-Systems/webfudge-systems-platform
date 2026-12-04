'use strict';

const { orgScopedController } = require('../../../utils/org-scoped-core');

module.exports = orgScopedController('api::organization-role.organization-role', { allowGlobal: true });
