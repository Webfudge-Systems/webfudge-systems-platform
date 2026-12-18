// Display metadata for channel types (inbox badges, settings cards). Keep in step with the backend channel `type` enum.
export const CHANNEL_META = {
  whatsapp: { label: 'WhatsApp', cls: 'bg-sage text-sage-ink dark:bg-green-950 dark:text-green-300' },
  instagram: { label: 'Instagram', cls: 'bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-300' },
  messenger: { label: 'Messenger', cls: 'bg-sky-soft text-blue-800 dark:bg-blue-950 dark:text-blue-300' },
  webchat: { label: 'Website chat', cls: 'bg-sand-soft text-orange-800 dark:bg-orange-950 dark:text-orange-300' },
  email: { label: 'Email', cls: 'bg-canvas text-ink-2 dark:bg-neutral-800 dark:text-neutral-300' },
  sms: { label: 'SMS', cls: 'bg-canvas text-ink-2 dark:bg-neutral-800 dark:text-neutral-300' },
}
export const channelLabel = (type) => CHANNEL_META[type]?.label || type || 'Channel'
export const META_TYPES = ['instagram', 'messenger']
