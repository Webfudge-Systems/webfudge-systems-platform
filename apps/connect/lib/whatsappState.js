// Pure helpers for the WhatsApp onboarding page (no imports, so they are unit tested directly).
export const STATE_LABEL = { live: 'Connected', awaiting_webhook: 'Waiting for first message', error: 'Needs attention', disconnected: 'Disconnected' }
export const STATE_CLASS = {
  live: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  awaiting_webhook: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  error: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  disconnected: 'bg-gray-100 text-gray-700 dark:bg-neutral-800 dark:text-neutral-300',
}

/** Missing required fields for a provider form, in order. Pure, so it is unit tested. */
export const missingFields = (provider, values) => (provider?.fields || []).filter((f) => f.required && !String(values?.[f.key] ?? '').trim()).map((f) => f.key)
