// Pure helpers for the WhatsApp onboarding page (no imports, so they are unit tested directly).
export const STATE_LABEL = { live: 'Connected', awaiting_webhook: 'Waiting for first message', error: 'Needs attention', disconnected: 'Disconnected' }
export const STATE_CLASS = {
  live: 'bg-sage text-sage-ink',
  awaiting_webhook: 'bg-sand-soft text-sand-ink',
  error: 'bg-rose-soft text-rose-ink',
  disconnected: 'bg-canvas text-ink-2',
}

/** Missing required fields for a provider form, in order. Pure, so it is unit tested. */
export const missingFields = (provider, values) => (provider?.fields || []).filter((f) => f.required && !String(values?.[f.key] ?? '').trim()).map((f) => f.key)
