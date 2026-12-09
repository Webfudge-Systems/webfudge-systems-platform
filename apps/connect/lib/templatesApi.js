import { getApiUrl } from '@webfudge/utils'
// WhatsApp templates API (C7). Listing/sending: any role. Create/edit/submit/sync: Manager+ (enforced on the server too).
const API = (process.env.NEXT_PUBLIC_STRAPI_URL || getApiUrl()).replace(/\/+$/, '')
const BASE = API.replace(/\/api$/, '')

async function call(method, path, body) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('auth-token') || localStorage.getItem('strapi_token') : null
  const org = typeof window !== 'undefined' ? localStorage.getItem('current-org-id') : null
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': org } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(json?.error?.message || `Request failed (${res.status})`), { status: res.status, details: json?.error?.details })
  return json.data
}

export const listTemplates = (params = {}) => call('GET', `/connect-templates${Object.keys(params).length ? `?${new URLSearchParams(params)}` : ''}`)
export const createTemplate = (body) => call('POST', '/connect-templates', body)
export const saveTemplate = (id, body) => call('PUT', `/connect-templates/${id}`, body)
export const deleteTemplate = (id) => call('DELETE', `/connect-templates/${id}`)
export const submitTemplate = (id) => call('POST', `/connect-templates/${id}/submit`)
export const syncTemplates = (channelId) => call('POST', '/connect-templates/sync', { channelId })
export const previewTemplate = (id, params) => call('POST', `/connect-templates/${id}/preview`, params ? { params } : undefined)
export const sendTemplate = (id, conversationId, params) => call('POST', `/connect-templates/${id}/send`, { conversationId, ...(params ? { params } : {}) })
export const listWhatsappChannels = async () => (await call('GET', '/channels')).filter((c) => c.type === 'whatsapp' && c.provider === 'gupshup')

export const MAPPING_SOURCES = [
  ['', 'Ask when sending'], ['contact.firstName', 'Contact first name'], ['contact.lastName', 'Contact last name'], ['contact.name', 'Contact full name'],
  ['contact.phone', 'Contact phone'], ['contact.email', 'Contact email'], ['contact.company', 'Contact company'],
  ['deal.name', 'Latest deal name'], ['deal.value', 'Latest deal value'], ['org.name', 'Your organization name'],
]
export const extractVars = (text) => [...new Set([...String(text || '').matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b)
export const renderText = (text, values = []) => String(text || '').replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => values[Number(n) - 1] || `{{${n}}}`)
