/** Invoice runs on both platforms; this only switches on the SaaS access gate and plans. */
export const IS_SAAS = (process.env.NEXT_PUBLIC_PLATFORM_MODE || '').toLowerCase() === 'saas'
