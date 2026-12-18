'use strict';

const { createInvoiceCrud } = require('../../../utils/invoice-crud');

module.exports = createInvoiceCrud('api::invoice-customer.invoice-customer', {"area":"customers","filterable":["status"],"search":["name","company","email","phone"]});
