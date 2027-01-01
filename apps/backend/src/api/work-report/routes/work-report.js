'use strict';

/** Fudge Work reports. Auth via global jwt-auth middleware. */
module.exports = {
  routes: [{ method: 'GET', path: '/work-reports', handler: 'work-report.overview', config: { auth: false, policies: [], middlewares: [] } }],
};
