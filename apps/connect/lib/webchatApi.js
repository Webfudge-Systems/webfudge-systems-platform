// Website chat settings API (C11). Admin/Owner only on the server too.
const API = (process.env.NEXT_PUBLIC_STRAPI_URL || process.env.NEXT_PUBLIC_API_URL || (process.env.NODE_ENV === 'production' ? 'https://api.webfudge.in' : 'http://localhost:1338')).replace(/\/+$/, '')
export const API_BASE = API.replace(/\/api$/, '')
export const WIDGET_VERSION = '1'

async function call(method, path, body) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('auth-token') || localStorage.getItem('strapi_token') : null
  const org = typeof window !== 'undefined' ? localStorage.getItem('current-org-id') : null
  const res = await fetch(`${API_BASE}/api/connect-webchat${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': org } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error?.message || `Request failed (${res.status})`)
  return json.data
}

export const listWidgets = () => call('GET', '/widgets')
export const createWidget = (body) => call('POST', '/widgets', body)
export const updateWidget = (id, body) => call('PUT', `/widgets/${id}`, body)
export const rotateWidgetKey = (id) => call('POST', `/widgets/${id}/rotate-key`)

/** The one-line install snippet shown in settings. */
export function installSnippet(widgetKey, origin) {
  return `<script src="${origin}/widget.js?v=${WIDGET_VERSION}" data-key="${widgetKey}" data-api="${API_BASE}" async></script>`
}
