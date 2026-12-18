'use strict';

const { createCoreService } = require('@strapi/strapi').factories;

module.exports = createCoreService('api::invoice-item.invoice-item');
