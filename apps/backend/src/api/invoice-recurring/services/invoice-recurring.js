'use strict';

const { createCoreService } = require('@strapi/strapi').factories;

module.exports = createCoreService('api::invoice-recurring.invoice-recurring');
