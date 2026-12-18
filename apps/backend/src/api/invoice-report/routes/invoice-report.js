'use strict';

module.exports = {
  type: 'content-api',
  routes: [{ method: 'GET', path: '/invoice-reports/summary', handler: 'api::invoice-report.invoice-report.summary', config: { auth: false } }],
};
