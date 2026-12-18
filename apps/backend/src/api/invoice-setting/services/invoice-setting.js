'use strict';

const { createCoreService } = require('@strapi/strapi').factories;

module.exports = createCoreService('api::invoice-setting.invoice-setting');
