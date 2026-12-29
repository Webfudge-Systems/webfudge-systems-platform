/** Fudge People is SaaS only: the Internal build never serves it (see scripts/saas-only.js). */
export const IS_SAAS = (process.env.NEXT_PUBLIC_PLATFORM_MODE || '').toLowerCase() === 'saas'
