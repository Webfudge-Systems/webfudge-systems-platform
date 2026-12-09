'use strict';

/** Connect C17 CTWA ads report (SaaS only). Auth via the global jwt-auth middleware; Manager+ is checked in the controller. */
module.exports = {
  type: 'content-api',
  routes: [{ method: 'GET', path: '/connect-ctwa/report', handler: 'api::connect.ctwa.report', config: { auth: false, policies: [], middlewares: [] } }],
};
