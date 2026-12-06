'use strict';

const { createCoreService } = require('@strapi/strapi').factories;

module.exports = createCoreService('api::crm-dedupe-report.crm-dedupe-report');
