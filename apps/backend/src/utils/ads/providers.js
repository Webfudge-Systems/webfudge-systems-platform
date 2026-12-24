'use strict';

/**
 * Fudge Ads provider layer. One interface per ad platform (Meta and Google Ads), so the service and the API
 * never care which one they talk to. Both exist only through the MOCK transport today:
 *
 *   ADS_TRANSPORT=mock (default, also used by tests)  deterministic sample data, never calls out, spends no money
 *   anything else                                      refused with PROVIDER_NOT_ENABLED until the live transport ships
 *
 * Accounts connected through the mock carry mode "test" and the UI labels them "Test mode".
 * No credentials are accepted, stored or logged by this layer.
 *
 * A provider implements:
 *   connect({ mode })                         -> { accounts: [{ externalId, name, currency, timezone, pageName, pixelId }] }
 *   validate(kind, input, ctx)                -> string[]   (platform rules, checked before publishing)
 *   publish(kind, entity, ctx)                -> { externalId, status }
 *   setStatus(kind, externalId, status)       -> { status }
 *   structure(account)                        -> sample campaigns, ad sets, ads, creatives and audiences (first sync, test mode)
 *   insights({ campaigns, from, to })         -> daily rows, plus breakdown rows
 *   leads({ campaigns, since })               -> instant-form leads
 */

const fail = (status, message, code) => Object.assign(new Error(message), { status, code });

// ---- deterministic pseudo-random, so the same campaign and day always give the same numbers ----
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function rng(seed) {
  let a = hash(String(seed));
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (r, lo, hi) => lo + r() * (hi - lo);
const iso = (d) => d.toISOString().slice(0, 10);
const DAY = 86400000;

const OBJECTIVES = ['leads', 'traffic', 'sales', 'awareness', 'engagement'];
const CTAS = ['LEARN_MORE', 'SIGN_UP', 'SHOP_NOW', 'GET_QUOTE', 'CONTACT_US', 'BOOK_NOW', 'WHATSAPP_MESSAGE'];
const PLACEMENTS = ['facebook_feed', 'instagram_feed', 'instagram_stories', 'instagram_reels', 'facebook_reels', 'audience_network'];
const OPTIMIZATION = { leads: 'LEAD_GENERATION', traffic: 'LINK_CLICKS', sales: 'OFFSITE_CONVERSIONS', awareness: 'REACH', engagement: 'POST_ENGAGEMENT' };
const MIN_DAILY_BUDGET = 100; // INR; Meta's real minimum varies by currency and objective

const BREAKDOWNS = {
  age: [['18-24', 0.16], ['25-34', 0.38], ['35-44', 0.28], ['45+', 0.18]],
  gender: [['female', 0.54], ['male', 0.44], ['unknown', 0.02]],
  placement: [['facebook_feed', 0.34], ['instagram_feed', 0.28], ['instagram_stories', 0.2], ['instagram_reels', 0.18]],
  device: [['mobile', 0.82], ['desktop', 0.18]],
};


const LABELS = (pairs) => pairs.map(([value, label]) => [value, label]);
const CTA_PAIRS = [['LEARN_MORE', 'Learn more'], ['SIGN_UP', 'Sign up'], ['SHOP_NOW', 'Shop now'], ['GET_QUOTE', 'Get quote'], ['CONTACT_US', 'Contact us'], ['BOOK_NOW', 'Book now']];

/**
 * What differs per platform, sent to the UI with /ads/providers so the campaign form shows the right choices
 * and limits. apps/ads/lib/platforms.js mirrors this; a test keeps the two equal.
 */
const CAPABILITIES = {
  meta: {
    brand: 'Meta',
    placements: LABELS([['facebook_feed', 'Facebook feed'], ['instagram_feed', 'Instagram feed'], ['instagram_stories', 'Instagram stories'], ['instagram_reels', 'Instagram reels'], ['facebook_reels', 'Facebook reels'], ['audience_network', 'Audience Network']]),
    defaultPlacements: ['facebook_feed', 'instagram_feed'],
    placementWord: 'placement',
    ctas: [...CTA_PAIRS, ['WHATSAPP_MESSAGE', 'Send WhatsApp message']],
    headlineMax: 40,
    textMax: 500,
    textLabel: 'Primary text',
    minDailyBudget: 100,
    minAge: 13,
    creativeAlwaysRequired: true,
    textOnlyPlacements: [],
    breakdownLabels: { placement: 'Placement' },
  },
  google: {
    brand: 'Google',
    placements: LABELS([['google_search', 'Google Search'], ['search_partners', 'Search partners'], ['display_network', 'Display Network'], ['youtube', 'YouTube'], ['discover', 'Discover and Gmail']]),
    defaultPlacements: ['google_search', 'search_partners'],
    placementWord: 'network',
    ctas: CTA_PAIRS,
    headlineMax: 30,
    textMax: 90,
    textLabel: 'Description',
    minDailyBudget: 50,
    minAge: 18,
    creativeAlwaysRequired: false,
    textOnlyPlacements: ['google_search', 'search_partners'],
    breakdownLabels: { placement: 'Network' },
  },
};

/** Google needs an image or video only when the ad set runs outside Search. */
const needsCreative = (caps, placements) => caps.creativeAlwaysRequired || !(placements || []).length || (placements || []).some((p) => !caps.textOnlyPlacements.includes(p));

function validateGoogle(kind, input, ctx = {}) {
  const caps = CAPABILITIES.google;
  const errors = [];
  const text = (v) => String(v ?? '').trim();
  if (!text(input.name)) errors.push('A name is required.');
  if (kind === 'campaign') {
    if (!OBJECTIVES.includes(input.objective)) errors.push('Choose a campaign objective.');
    const budget = Number(input.budget);
    if (input.budget == null || Number.isNaN(budget) || budget <= 0) errors.push('Set a budget greater than zero.');
    else if (input.budgetType !== 'lifetime' && budget < caps.minDailyBudget) errors.push(`The daily budget must be at least ${caps.minDailyBudget} ${ctx.currency || 'INR'}.`);
    if (input.endDate && input.startDate && input.endDate < input.startDate) errors.push('The end date is before the start date.');
    if (input.budgetType === 'lifetime' && !input.endDate) errors.push('A lifetime budget needs an end date.');
  }
  if (kind === 'ad-set') {
    const t = input.targeting || {};
    if (!Array.isArray(t.countries) || !t.countries.length) errors.push('Pick at least one country to target.');
    if (t.ageMin != null && t.ageMax != null && Number(t.ageMin) > Number(t.ageMax)) errors.push('The minimum age is above the maximum age.');
    if (Number(t.ageMin) < caps.minAge) errors.push(`Google Ads only targets adults: the minimum age is ${caps.minAge}.`);
    if (!Array.isArray(input.placements) || !input.placements.length) errors.push('Pick at least one network.');
  }
  if (kind === 'ad') {
    if (!text(input.headline)) errors.push('Add a headline.');
    else if (text(input.headline).length > caps.headlineMax) errors.push(`Keep the headline to ${caps.headlineMax} characters or fewer.`);
    if (!text(input.primaryText)) errors.push('Add the description.');
    else if (text(input.primaryText).length > caps.textMax) errors.push(`The description is too long (${caps.textMax} characters at most).`);
    if (!/^https?:\/\//i.test(text(input.destinationUrl))) errors.push('The destination must be a full web address starting with http.');
    if (!input.creative && needsCreative(caps, ctx.placements)) errors.push('Choose a creative from the library: Display, YouTube and Discover ads need an image or video.');
  }
  return errors;
}

function validateMeta(kind, input, ctx = {}) {
  const errors = [];
  const text = (v) => String(v ?? '').trim();
  if (!text(input.name)) errors.push('A name is required.');
  if (kind === 'campaign') {
    if (!OBJECTIVES.includes(input.objective)) errors.push('Choose a campaign objective.');
    const budget = Number(input.budget);
    if (input.budget == null || Number.isNaN(budget) || budget <= 0) errors.push('Set a budget greater than zero.');
    else if (input.budgetType !== 'lifetime' && budget < MIN_DAILY_BUDGET) errors.push(`The daily budget must be at least ${MIN_DAILY_BUDGET} ${ctx.currency || 'INR'}.`);
    if (input.endDate && input.startDate && input.endDate < input.startDate) errors.push('The end date is before the start date.');
    if (input.budgetType === 'lifetime' && !input.endDate) errors.push('A lifetime budget needs an end date.');
  }
  if (kind === 'ad-set') {
    const t = input.targeting || {};
    if (!Array.isArray(t.countries) || !t.countries.length) errors.push('Pick at least one country to target.');
    if (t.ageMin != null && t.ageMax != null && Number(t.ageMin) > Number(t.ageMax)) errors.push('The minimum age is above the maximum age.');
    if (Number(t.ageMin) < 13) errors.push('Meta does not allow targeting under 13.');
    if (!Array.isArray(input.placements) || !input.placements.length) errors.push('Pick at least one placement.');
  }
  if (kind === 'ad') {
    if (!text(input.headline)) errors.push('Add a headline.');
    else if (text(input.headline).length > 40) errors.push('Keep the headline to 40 characters or fewer.');
    if (!text(input.primaryText)) errors.push('Add the primary text.');
    else if (text(input.primaryText).length > 500) errors.push('Primary text is too long (500 characters at most).');
    if (!/^https?:\/\//i.test(text(input.destinationUrl))) errors.push('The destination must be a full web address starting with http.');
    if (!input.creative) errors.push('Choose a creative from the library.');
  }
  return errors;
}

// ---- the mock providers ---------------------------------------------------------------------
// One mock engine, two profiles (Meta, Google). The profile holds what differs: accounts, sample structure and
// the shape of the numbers. Nothing here ever leaves the process.
const PROFILES = {
  meta: {
    key: 'meta', label: 'Meta (Facebook and Instagram)', validate: validateMeta, formName: 'Instant form',
    cpm: [55, 110], ctr: [0.009, 0.024], leadCost: [140, 340], saleCost: [260, 520], roas: [2.6, 4.8],
    devices: [['mobile', 0.82], ['desktop', 0.18]],
    placements: BREAKDOWNS.placement,
    accounts: [
      { externalId: 'act_TEST_1001', name: 'Sample Store (test)', currency: 'INR', timezone: 'Asia/Kolkata', pageName: 'Sample Store', pixelId: 'TEST_PIXEL_1' },
      { externalId: 'act_TEST_2002', name: 'Sample Clinic (test)', currency: 'INR', timezone: 'Asia/Kolkata', pageName: 'Sample Clinic', pixelId: 'TEST_PIXEL_2' },
    ],
  },
  google: {
    key: 'google', label: 'Google Ads', validate: validateGoogle, formName: 'Lead form',
    cpm: [28, 70], ctr: [0.025, 0.06], leadCost: [110, 300], saleCost: [220, 460], roas: [3.2, 6],
    devices: [['mobile', 0.64], ['desktop', 0.32], ['tablet', 0.04]],
    placements: [['google_search', 0.46], ['search_partners', 0.12], ['display_network', 0.24], ['youtube', 0.18]],
    // Google's customer ids look like 123-456-7890. pageName and pixelId are Meta ideas, so they stay empty.
    accounts: [
      { externalId: 'gads_TEST_123-456-7890', name: 'Sample Store Search (test)', currency: 'INR', timezone: 'Asia/Kolkata', pageName: null, pixelId: null },
      { externalId: 'gads_TEST_234-567-8901', name: 'Sample Clinic Search (test)', currency: 'INR', timezone: 'Asia/Kolkata', pageName: null, pixelId: null },
    ],
  },
};


// Sample Google Ads account: Search first (text only), then Display and YouTube (which need an image or video).
function googleStructure(account) {
  const tag = (account.externalId || 'acct').replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase();
  const ago = (n) => iso(new Date(Date.now() - n * DAY));
  const camps = [
    { key: 'a', name: 'Search: service enquiries', objective: 'leads', status: 'active', budget: 1200, start: ago(80) },
    { key: 'b', name: 'Search: brand name', objective: 'sales', status: 'active', budget: 700, start: ago(90) },
    { key: 'c', name: 'YouTube: new city awareness', objective: 'awareness', status: 'paused', budget: 500, start: ago(40) },
    { key: 'd', name: 'Display: website visitors', objective: 'traffic', status: 'active', budget: 400, start: ago(20) },
  ];
  const search = ['google_search', 'search_partners'];
  const adsFor = (c) => (c.key === 'c'
    ? [{ key: `${c.key}1a`, name: 'City film', creative: 'g3', headline: 'Now open in your city', primaryText: 'Visit our new branch this month.', callToAction: 'LEARN_MORE', destinationUrl: 'https://example.com/city' }]
    : c.key === 'd'
      ? [{ key: `${c.key}1a`, name: 'Banner', creative: 'g1', headline: 'Still thinking it over?', primaryText: 'Come back and finish what you started.', callToAction: 'SHOP_NOW', destinationUrl: 'https://example.com/offer' },
         { key: `${c.key}1b`, name: 'Square', creative: 'g2', headline: 'Your offer is waiting', primaryText: 'Save 15 percent when you order today.', callToAction: 'SHOP_NOW', destinationUrl: 'https://example.com/offer' }]
      : [{ key: `${c.key}1a`, name: 'Search ad 1', creative: null, headline: 'Trusted local service', primaryText: 'Book online in two minutes. Free quote, no obligation.', callToAction: 'GET_QUOTE', destinationUrl: 'https://example.com/services' },
         { key: `${c.key}1b`, name: 'Search ad 2', creative: null, headline: 'Quote in 24 hours', primaryText: 'Rated 4.8 by 1,200 customers. Talk to an expert today.', callToAction: 'CONTACT_US', destinationUrl: 'https://example.com/services' }]);
  return {
    creatives: [
      { key: 'g1', name: 'Display banner', type: 'image', aspect: '1.91:1', tags: ['display'], assetUrl: 'https://placehold.co/1200x628/FFEADD/15140F?text=Banner' },
      { key: 'g2', name: 'Square promo', type: 'image', aspect: '1:1', tags: ['display', 'square'], assetUrl: 'https://placehold.co/1200x1200/F5630F/FFFFFF?text=Promo' },
      { key: 'g3', name: 'City film (YouTube)', type: 'video', aspect: '16:9', tags: ['youtube'], assetUrl: 'https://placehold.co/1920x1080/15140F/FFFFFF?text=Film' },
    ],
    audiences: [
      { key: 'u1', name: 'Metro cities, 25 to 54', type: 'saved', size: 6200000, definition: { countries: ['IN'], ageMin: 25, ageMax: 54, interests: ['Local services'] } },
      { key: 'u2', name: 'Website visitors (30 days)', type: 'website', size: 9800, definition: { source: 'google_tag', days: 30 } },
    ],
    campaigns: camps.map((c) => ({
      ...c,
      externalId: `mock_campaign_${tag}_${c.key}`,
      adSets: [{
        key: `${c.key}1`,
        name: `${c.name}: main`,
        dailyBudget: c.budget,
        audience: 'u1',
        placements: c.key === 'c' ? ['youtube'] : c.key === 'd' ? ['display_network'] : search,
        targeting: { countries: ['IN'], ageMin: 25, ageMax: 54 },
        ads: adsFor(c),
      }],
    })),
    today: iso(new Date()),
  };
}

function createMock(profile) {
  const caps = CAPABILITIES[profile.key];
  const validate = profile.validate;
  const breakdowns = { ...BREAKDOWNS, placement: profile.placements, device: profile.devices };
  let seq = 0;
  const nextId = (kind) => `mock_${kind}_${Date.now().toString(36)}${(seq += 1)}`;
  return {
    key: profile.key,
    label: profile.label,
    transport: 'mock',
    available: true,
    capabilities: caps,

    async connect() {
      return {
        accounts: profile.accounts,
      };
    },

    validate,

    async publish(kind, entity) {
      const errors = validate(kind, entity.input || entity, entity.ctx);
      if (errors.length) throw fail(422, errors[0], 'PLATFORM_REJECTED');
      return { externalId: nextId(kind), status: kind === 'ad' ? 'in_review' : 'active' };
    },

    async setStatus(kind, externalId, status) {
      if (!externalId) throw fail(422, 'This item has not been published yet.', 'NOT_PUBLISHED');
      return { status };
    },

    structure(account) {
      if (profile.key === 'google') return googleStructure(account);
      const tag = (account.externalId || 'acct').replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase();
      const today = iso(new Date());
      const ago = (n) => iso(new Date(Date.now() - n * DAY));
      const camps = [
        { key: 'a', name: 'Spring offer: lead form', objective: 'leads', status: 'active', budget: 1500, start: ago(75) },
        { key: 'b', name: 'Always-on retargeting', objective: 'sales', status: 'active', budget: 900, start: ago(90) },
        { key: 'c', name: 'Brand reach: new city', objective: 'awareness', status: 'paused', budget: 600, start: ago(45) },
        { key: 'd', name: 'Webinar traffic', objective: 'traffic', status: 'active', budget: 500, start: ago(18) },
      ];
      return {
        creatives: [
          { key: 'c1', name: 'Spring hero (square)', type: 'image', aspect: '1:1', tags: ['spring', 'hero'], assetUrl: `https://placehold.co/1080x1080/F5630F/FFFFFF?text=Spring` },
          { key: 'c2', name: 'Product story (vertical)', type: 'image', aspect: '9:16', tags: ['story'], assetUrl: `https://placehold.co/1080x1920/15140F/FFFFFF?text=Story` },
          { key: 'c3', name: 'Customer reel', type: 'video', aspect: '9:16', tags: ['reel', 'ugc'], assetUrl: `https://placehold.co/1080x1920/E1EFD6/15140F?text=Reel` },
          { key: 'c4', name: 'Offer banner', type: 'image', aspect: '1.91:1', tags: ['offer'], assetUrl: `https://placehold.co/1200x628/FFEADD/15140F?text=Offer` },
        ],
        audiences: [
          { key: 'u1', name: 'Metro cities, 25 to 44', type: 'saved', size: 4800000, definition: { countries: ['IN'], ageMin: 25, ageMax: 44, interests: ['Online shopping'] } },
          { key: 'u2', name: 'Website visitors (30 days)', type: 'website', size: 12400, definition: { source: 'pixel', days: 30 } },
          { key: 'u3', name: 'Customer list (uploaded)', type: 'custom_list', size: 3150, definition: { source: 'csv', rows: 3150 } },
        ],
        campaigns: camps.map((c) => ({
          ...c,
          externalId: `mock_campaign_${tag}_${c.key}`,
          adSets: [
            { key: `${c.key}1`, name: `${c.name}: broad`, dailyBudget: c.budget, audience: 'u1', placements: ['facebook_feed', 'instagram_feed'], targeting: { countries: ['IN'], ageMin: 25, ageMax: 44 }, ads: [
              { key: `${c.key}1a`, name: 'Hero image', creative: 'c1', headline: 'Spring offer ends soon', primaryText: 'Book this week and save 20 percent.', callToAction: 'LEARN_MORE', destinationUrl: 'https://example.com/spring' },
              { key: `${c.key}1b`, name: 'Offer banner', creative: 'c4', headline: 'Save 20 percent', primaryText: 'A limited offer for new customers.', callToAction: 'SIGN_UP', destinationUrl: 'https://example.com/spring' },
            ] },
            { key: `${c.key}2`, name: `${c.name}: stories and reels`, dailyBudget: Math.round(c.budget / 2), audience: 'u2', placements: ['instagram_stories', 'instagram_reels'], targeting: { countries: ['IN'], ageMin: 18, ageMax: 40 }, ads: [
              { key: `${c.key}2a`, name: 'Reel', creative: 'c3', headline: 'See why customers choose us', primaryText: 'Real stories from real customers.', callToAction: 'LEARN_MORE', destinationUrl: 'https://example.com/stories' },
            ] },
          ],
        })),
        today,
      };
    },

    insights({ campaigns, from, to }) {
      const rows = [];
      const start = Date.parse(`${from}T00:00:00Z`);
      const end = Date.parse(`${to}T00:00:00Z`);
      for (const c of campaigns) {
        if (['draft', 'archived'].includes(c.status)) continue;
        const first = c.startDate ? Date.parse(`${c.startDate}T00:00:00Z`) : start;
        for (let t = Math.max(start, first); t <= end; t += DAY) {
          const date = iso(new Date(t));
          const r = rng(`${c.externalId || c.id}:${date}`);
          const weekend = [0, 6].includes(new Date(t).getUTCDay());
          const base = Number(c.budget) || 500;
          const spend = Math.round(base * between(r, 0.72, 1.06) * (weekend ? 0.9 : 1) * 100) / 100;
          const cpm = between(r, ...profile.cpm);
          const impressions = Math.round((spend / cpm) * 1000);
          const reach = Math.round(impressions * between(r, 0.62, 0.82));
          const clicks = Math.round(impressions * between(r, ...profile.ctr));
          let results = 0;
          let revenue = 0;
          if (c.objective === 'leads') results = Math.round(spend / between(r, ...profile.leadCost));
          else if (c.objective === 'sales') { results = Math.round(spend / between(r, ...profile.saleCost)); revenue = Math.round(spend * between(r, ...profile.roas)); }
          else if (c.objective === 'traffic') results = Math.round(clicks * between(r, 0.7, 0.9));
          else if (c.objective === 'awareness') results = Math.round(reach / 25); // engaged reach, so totals stay comparable
          else results = Math.round(clicks * between(r, 1.8, 3.2));
          rows.push({ date, campaignId: c.id, campaignName: c.name, breakdown: 'none', breakdownValue: null, spend, impressions, reach, clicks, results, revenue });
          if (t >= end - 30 * DAY) {
            for (const [dim, parts] of Object.entries(breakdowns)) {
              for (const [value, share] of parts) {
                const k = share * between(r, 0.85, 1.15);
                rows.push({ date, campaignId: c.id, campaignName: c.name, breakdown: dim, breakdownValue: value, spend: Math.round(spend * k * 100) / 100, impressions: Math.round(impressions * k), reach: Math.round(reach * k), clicks: Math.round(clicks * k), results: Math.round(results * k), revenue: Math.round(revenue * k) });
              }
            }
          }
        }
      }
      return rows;
    },

    leads({ campaigns, since }) {
      const out = [];
      const names = ['Asha Verma', 'Rohan Mehta', 'Priya Nair', 'Imran Shaikh', 'Kavya Reddy', 'Arjun Patel', 'Neha Kapoor', 'Sanjay Rao'];
      const from = Date.parse(`${since}T00:00:00Z`);
      for (const c of campaigns.filter((x) => x.objective === 'leads' && x.status !== 'draft')) {
        for (let t = from; t <= Date.now(); t += DAY) {
          const date = iso(new Date(t));
          const r = rng(`${c.externalId || c.id}:lead:${date}`);
          const n = Math.round(between(r, 0, 3));
          for (let i = 0; i < n; i += 1) {
            const name = names[Math.floor(r() * names.length)];
            const slug = name.toLowerCase().replace(/\s+/g, '.');
            const id = `mock_lead_${c.externalId || c.id}_${date}_${i}`;
            out.push({ externalId: id, name, email: `${slug}.${i}${date.slice(8)}@example.test`, phone: `+9190000${String(Math.floor(r() * 90000) + 10000)}`, formName: profile.formName, campaignId: c.id, receivedAt: new Date(t + 36e5 * (9 + i)).toISOString() });
          }
        }
      }
      return out;
    },
  };
}

// ---- registry ------------------------------------------------------------------------------
const PROVIDERS = {
  meta: { key: 'meta', label: 'Meta (Facebook and Instagram)', available: true, factory: () => createMock(PROFILES.meta) },
  google: { key: 'google', label: 'Google Ads', available: true, factory: () => createMock(PROFILES.google) },
};
const instances = new Map();

function transport() {
  return String(process.env.ADS_TRANSPORT || 'mock').trim().toLowerCase();
}

/** The provider for a platform. Throws 422 for platforms that are not available yet or transports that are not enabled. */
function getProvider(key) {
  const def = PROVIDERS[key];
  if (!def) throw fail(400, `Unknown ad platform "${key}".`, 'UNKNOWN_PROVIDER');
  if (!def.available) throw fail(422, `${def.label} is not available yet.`, 'PROVIDER_UNAVAILABLE');
  if (transport() !== 'mock') throw fail(422, 'Live ad platform access is not enabled yet. Fudge Ads runs in test mode.', 'PROVIDER_NOT_ENABLED');
  if (!instances.has(key)) instances.set(key, def.factory());
  return instances.get(key);
}

const listProviders = () => Object.values(PROVIDERS).map((p) => ({ key: p.key, label: p.label, available: p.available, mode: p.available ? 'test' : null, capabilities: CAPABILITIES[p.key] }));

/** The platform's own rules for kind = campaign | ad-set | ad. Falls back to Meta for rows created before Google existed. */
const validateFor = (providerKey, kind, input, ctx) => (providerKey === 'google' ? validateGoogle : validateMeta)(kind, input, ctx);

module.exports = { getProvider, listProviders, createMock, createMockMeta: () => createMock(PROFILES.meta), createMockGoogle: () => createMock(PROFILES.google), validateMeta, validateGoogle, validateFor, CAPABILITIES, needsCreative, rng, hash, OBJECTIVES, CTAS, PLACEMENTS, OPTIMIZATION, BREAKDOWNS, MIN_DAILY_BUDGET };
