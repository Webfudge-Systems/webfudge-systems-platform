/**
 * Base URLs for every workspace app, for cross-app links and post-login redirects.
 * Override per environment with NEXT_PUBLIC_<APP>_APP_URL. When one is not set, a production build
 * falls back to the app's live address (never localhost); `next dev` uses each app's own port.
 * Env vars are referenced literally so Next.js can inline them at build time.
 */
const IS_PROD = process.env.NODE_ENV === 'production'
const LIVE_DOMAIN = process.env.NEXT_PUBLIC_PLATFORM_MODE === 'saas' ? 'webfudgesystems.in' : 'webfudge.in'
const fallback = (sub, port) => (IS_PROD ? `https://${sub}.${LIVE_DOMAIN}` : `http://localhost:${port}`)

const APP_URLS = {
  landing: process.env.NEXT_PUBLIC_SITE_URL || fallback('www', 3000),
  accounts: process.env.NEXT_PUBLIC_ACCOUNTS_APP_URL || fallback('accounts', 3003),
  vendor: process.env.NEXT_PUBLIC_VENDOR_APP_URL || fallback('vendor', 3004),
  pm: process.env.NEXT_PUBLIC_PM_APP_URL || fallback('pm', 3006),
  crm: process.env.NEXT_PUBLIC_CRM_APP_URL || fallback('crm', 3007),
  connect: process.env.NEXT_PUBLIC_CONNECT_APP_URL || fallback('connect', 3009),
  invoice: process.env.NEXT_PUBLIC_INVOICE_APP_URL || fallback('invoice', 3010),
  ads: process.env.NEXT_PUBLIC_ADS_APP_URL || fallback('ads', 3011),
  people: process.env.NEXT_PUBLIC_PEOPLE_APP_URL || fallback('people', 3012),
}

/** @param {'landing'|'accounts'|'vendor'|'pm'|'crm'|'connect'|'invoice'|'ads'|'people'} slug */
export function getAppUrl(slug) {
  return (APP_URLS[slug] || APP_URLS.landing).replace(/\/$/, '')
}
