'use strict';

const { createInvoiceCrud } = require('../../../utils/invoice-crud');

module.exports = createInvoiceCrud('api::invoice-item.invoice-item', {"area":"items","filterable":["status","type"],"search":["name","sku","description"]});
