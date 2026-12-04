'use strict';

/** Connect analytics (C19, SaaS only). Auth via the global jwt-auth middleware; Manager+ is checked in the controller. */
const C = 'api::connect.analytics';
const r = (path, handler) => ({ method: 'GET', path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [r('/connect-analytics/summary', 'summary'), r('/connect-analytics/timeseries', 'timeseries'), r('/connect-analytics/agents', 'agents')],
};
