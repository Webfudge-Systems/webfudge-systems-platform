/** Connect is SaaS only: the Internal build never serves it (see lib/build-guard.js). */
export const IS_SAAS = (process.env.NEXT_PUBLIC_PLATFORM_MODE || '').toLowerCase() === 'saas'
