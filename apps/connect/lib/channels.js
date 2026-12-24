// Display metadata for channel types (inbox badges, settings cards). Keep in step with the backend channel `type` enum.
export const CHANNEL_META = {
  whatsapp: { label: 'WhatsApp', cls: 'bg-sage text-sage-ink' },
  instagram: { label: 'Instagram', cls: 'bg-pink-100 text-pink-800' },
  messenger: { label: 'Messenger', cls: 'bg-sky-soft text-blue-800' },
  webchat: { label: 'Website chat', cls: 'bg-sand-soft text-orange-800' },
  email: { label: 'Email', cls: 'bg-canvas text-ink-2' },
  sms: { label: 'SMS', cls: 'bg-canvas text-ink-2' },
}
export const channelLabel = (type) => CHANNEL_META[type]?.label || type || 'Channel'
export const META_TYPES = ['instagram', 'messenger']
