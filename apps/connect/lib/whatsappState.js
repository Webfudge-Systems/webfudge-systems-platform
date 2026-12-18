// Pure helpers for the WhatsApp onboarding page (no imports, so they are unit tested directly).
export const STATE_LABEL = { live: 'Connected', awaiting_webhook: 'Waiting for first message', error: 'Needs attention', disconnected: 'Disconnected' }
export const STATE_CLASS = {
  live: 'bg-sage text-sage-ink dark:bg-emerald-950 dark:text-emerald-300',
  awaiting_webhook: 'bg-sand-soft text-sand-ink dark:bg-amber-950 dark:text-amber-300',
  error: 'bg-rose-soft text-rose-ink dark:bg-red-950 dark:text-red-300',
  disconnected: 'bg-canvas text-ink-2 dark:bg-neutral-800 dark:text-neutral-300',
}

/** Missing required fields for a provider form, in order. Pure, so it is unit tested. */
export const missingFields = (provider, values) => (provider?.fields || []).filter((f) => f.required && !String(values?.[f.key] ?? '').trim()).map((f) => f.key)
