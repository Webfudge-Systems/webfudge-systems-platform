/**
 * What differs between ad platforms, for the campaign form. Same numbers as CAPABILITIES in
 * apps/backend/src/utils/ads/providers.js (a test keeps them equal). The server still checks everything again.
 */
const CTAS = [['LEARN_MORE', 'Learn more'], ['SIGN_UP', 'Sign up'], ['SHOP_NOW', 'Shop now'], ['GET_QUOTE', 'Get quote'], ['CONTACT_US', 'Contact us'], ['BOOK_NOW', 'Book now']]

export const PLATFORMS = {
  meta: {
    brand: 'Meta',
    placements: [['facebook_feed', 'Facebook feed'], ['instagram_feed', 'Instagram feed'], ['instagram_stories', 'Instagram stories'], ['instagram_reels', 'Instagram reels'], ['facebook_reels', 'Facebook reels'], ['audience_network', 'Audience Network']],
    defaultPlacements: ['facebook_feed', 'instagram_feed'],
    placementWord: 'placement',
    ctas: [...CTAS, ['WHATSAPP_MESSAGE', 'Send WhatsApp message']],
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
    placements: [['google_search', 'Google Search'], ['search_partners', 'Search partners'], ['display_network', 'Display Network'], ['youtube', 'YouTube'], ['discover', 'Discover and Gmail']],
    defaultPlacements: ['google_search', 'search_partners'],
    placementWord: 'network',
    ctas: CTAS,
    headlineMax: 30,
    textMax: 90,
    textLabel: 'Description',
    minDailyBudget: 50,
    minAge: 18,
    creativeAlwaysRequired: false,
    textOnlyPlacements: ['google_search', 'search_partners'],
    breakdownLabels: { placement: 'Network' },
  },
}

export const PLATFORM_LIST = [{ value: 'meta', label: 'Meta' }, { value: 'google', label: 'Google Ads' }]
export const platformOf = (key) => PLATFORMS[key] || PLATFORMS.meta

/** An image or video is needed unless every network is text-only (Google Search). */
export const needsCreative = (caps, placements) =>
  caps.creativeAlwaysRequired || !(placements || []).length || (placements || []).some((p) => !caps.textOnlyPlacements.includes(p))

/** Every network shown is text-only, so the ad is previewed as a search result. */
export const isTextOnly = (caps, placements) => Boolean(placements?.length) && !needsCreative(caps, placements) && !caps.creativeAlwaysRequired
