'use strict';

/** Fudge Ads (SaaS only). Auth via the global jwt-auth middleware, app access via app-access ('ads'); roles and plan limits are checked in the controller. */
const C = 'api::ads.ads';
const r = (method, path, handler) => ({ method, path, handler: `${C}.${handler}`, config: { auth: false, policies: [], middlewares: [] } });

module.exports = {
  type: 'content-api',
  routes: [
    r('GET', '/ads/overview', 'overview'),
    r('GET', '/ads/providers', 'providers'),
    // ad accounts
    r('GET', '/ads/accounts', 'accounts'),
    r('GET', '/ads/accounts/discover', 'discover'),
    r('POST', '/ads/accounts', 'connect'),
    r('PUT', '/ads/accounts/:id', 'accountUpdate'),
    r('POST', '/ads/accounts/:id/sync', 'accountSync'),
    r('DELETE', '/ads/accounts/:id', 'accountDisconnect'),
    // campaigns (the builder saves the whole tree: campaign, ad sets, ads)
    r('GET', '/ads/campaigns', 'campaignList'),
    r('POST', '/ads/campaigns', 'campaignCreate'),
    r('GET', '/ads/campaigns/:id', 'campaignGet'),
    r('PUT', '/ads/campaigns/:id', 'campaignUpdate'),
    r('DELETE', '/ads/campaigns/:id', 'campaignRemove'),
    r('POST', '/ads/campaigns/:id/check', 'campaignCheck'),
    r('POST', '/ads/campaigns/:id/publish', 'campaignPublish'),
    r('POST', '/ads/campaigns/:id/pause', 'campaignPause'),
    r('POST', '/ads/campaigns/:id/resume', 'campaignResume'),
    r('POST', '/ads/campaigns/:id/archive', 'campaignArchive'),
    // creatives, audiences
    r('GET', '/ads/creatives', 'creativeList'),
    r('POST', '/ads/creatives', 'creativeCreate'),
    r('PUT', '/ads/creatives/:id', 'creativeUpdate'),
    r('DELETE', '/ads/creatives/:id', 'creativeRemove'),
    r('GET', '/ads/audiences', 'audienceList'),
    r('POST', '/ads/audiences', 'audienceCreate'),
    r('PUT', '/ads/audiences/:id', 'audienceUpdate'),
    r('DELETE', '/ads/audiences/:id', 'audienceRemove'),
    // reports, leads
    r('GET', '/ads/reports', 'report'),
    r('GET', '/ads/leads', 'leadList'),
    r('POST', '/ads/leads/push', 'leadPush'),
  ],
};
