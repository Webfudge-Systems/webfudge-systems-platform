'use strict';

/**
 * G24 ad-spend adapters. An adapter returns daily spend rows for a date range:
 *   { date, platform, campaignId, campaignName, adId, adName, spend, impressions, clicks, currency }
 * Live Meta / Google pulls (and later Fudge Ads) plug in here; until credentials exist they report
 * `not_configured`, and spend is entered by hand or by CSV. `mock` is deterministic and never calls
 * out, so the whole report can be exercised without an ad account.
 */

const DAY = 24 * 3600 * 1000;
const iso = (d) => d.toISOString().slice(0, 10);

function datesBetween(from, to) {
  const out = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`) && out.length < 400; t += DAY) out.push(iso(new Date(t)));
  return out;
}

const MOCK_CAMPAIGNS = [
  { campaignId: 'mock_c1', campaignName: 'Mock · Spring Offer', ads: [{ adId: 'mock_a1', adName: 'Video A', daily: 900 }, { adId: 'mock_a2', adName: 'Carousel B', daily: 600 }] },
  { campaignId: 'mock_c2', campaignName: 'Mock · Retargeting', ads: [{ adId: 'mock_a3', adName: 'Static C', daily: 400 }] },
];

const mock = {
  key: 'mock',
  label: 'Sample data (no ad account)',
  platform: 'meta',
  isConfigured: () => true,
  async fetchSpend({ from, to }) {
    const rows = [];
    for (const date of datesBetween(from, to)) {
      for (const c of MOCK_CAMPAIGNS) {
        for (const a of c.ads) {
          rows.push({
            date, platform: 'meta', campaignId: c.campaignId, campaignName: c.campaignName, adId: a.adId, adName: a.adName,
            spend: a.daily, impressions: a.daily * 12, clicks: Math.round(a.daily / 9), currency: 'INR',
          });
        }
      }
    }
    return rows;
  },
};

const notConfigured = (key, label, platform) => ({
  key, label, platform,
  isConfigured: () => false,
  async fetchSpend() {
    const err = new Error(`${label} is not connected yet. Enter spend by hand or import a CSV.`);
    err.code = 'NOT_CONFIGURED';
    throw err;
  },
});

const ADAPTERS = {
  mock,
  meta: notConfigured('meta', 'Meta Ads', 'meta'),
  google: notConfigured('google', 'Google Ads', 'google'),
};

/** The mock adapter writes sample rows, so keep it out of production unless asked for. */
function mockAllowed() {
  return process.env.NODE_ENV !== 'production' || process.env.AD_SPEND_ALLOW_MOCK === 'true';
}

function listAdapters() {
  return Object.values(ADAPTERS)
    .filter((a) => a.key !== 'mock' || mockAllowed())
    .map((a) => ({ key: a.key, label: a.label, platform: a.platform, configured: a.isConfigured() }));
}

function getAdapter(key) {
  const a = ADAPTERS[key];
  if (!a || (key === 'mock' && !mockAllowed())) return null;
  return a;
}

module.exports = { getAdapter, listAdapters, datesBetween };
