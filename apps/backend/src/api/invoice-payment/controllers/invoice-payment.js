'use strict';

const { createInvoiceCrud } = require('../../../utils/invoice-crud');

module.exports = createInvoiceCrud('api::invoice-payment.invoice-payment', {"area":"payments","filterable":["invoice","method"],"search":["reference","notes"],"populate":["invoice"]});
