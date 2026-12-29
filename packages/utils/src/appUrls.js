/**
 * Base URLs for every workspace app, for cross-app links and post-login redirects.
 * Override per environment with NEXT_PUBLIC_<APP>_APP_URL; defaults match each app's `next dev -p` port.
 * Env vars are referenced literally so Next.js can inline them at build time.
 */
const APP_URLS = {
  landing: process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
  accounts: process.env.NEXT_PUBLIC_ACCOUNTS_APP_URL || 'http://localhost:3003',
  vendor: process.env.NEXT_PUBLIC_VENDOR_APP_URL || 'http://localhost:3004',
  pm: process.env.NEXT_PUBLIC_PM_APP_URL || 'http://localhost:3006',
  crm: process.env.NEXT_PUBLIC_CRM_APP_URL || 'http://localhost:3007',
  connect: process.env.NEXT_PUBLIC_CONNECT_APP_URL || 'http://localhost:3009',
  invoice: process.env.NEXT_PUBLIC_INVOICE_APP_URL || 'http://localhost:3010',
  ads: process.env.NEXT_PUBLIC_ADS_APP_URL || 'http://localhost:3011',
  people: process.env.NEXT_PUBLIC_PEOPLE_APP_URL || 'http://localhost:3012',
}

/** @param {'landing'|'accounts'|'vendor'|'pm'|'crm'|'connect'|'invoice'|'ads'|'people'} slug */
export function getAppUrl(slug) {
  return (APP_URLS[slug] || APP_URLS.landing).replace(/\/$/, '')
}
