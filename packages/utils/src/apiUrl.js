/**
 * Single source of truth for the Strapi API base URL.
 * Env vars are referenced literally so Next.js can inline them at build time.
 *
 * SaaS mode (NEXT_PUBLIC_PLATFORM_MODE=saas): NEXT_PUBLIC_API_URL is
 * required in production builds. There is no hardcoded default, so a missing variable fails the build
 * instead of silently talking to the Internal API.
 * Internal mode: unchanged defaults (https://api.webfudge.in in production, localhost in dev).
 */
export function getApiUrl() {
  const explicit = process.env.NEXT_PUBLIC_API_URL
  const isProd = process.env.NODE_ENV === 'production'
  const isSaas = (process.env.NEXT_PUBLIC_PLATFORM_MODE || '').toLowerCase() === 'saas'
  let url = explicit
  if (!url) {
    if (isSaas && isProd) {
      throw new Error(
        '[webfudge] NEXT_PUBLIC_API_URL is not set but NEXT_PUBLIC_PLATFORM_MODE=saas. ' +
          'Set it to the SaaS Strapi API URL; refusing to fall back to the Internal API.'
      )
    }
    url = isProd ? 'https://api.webfudge.in' : 'http://localhost:1338'
  }
  return url.replace(/\/+$/, '')
}
