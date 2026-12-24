import { getApiUrl } from '@webfudge/utils'

// Minimal authenticated client for the Strapi API (same token + org keys @webfudge/auth stores).
export const API_BASE = getApiUrl()

export function authHeaders() {
  if (typeof window === 'undefined') return {}
  const token = localStorage.getItem('auth-token') || localStorage.getItem('strapi_token')
  const org = localStorage.getItem('current-org-id')
  return { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': org } : {}) }
}

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message)
    this.status = status
    this.details = details
    this.code = details?.code
  }
}

export async function request(method, path, body) {
  const res = await fetch(`${API_BASE}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let json = null
  try {
    json = await res.json()
  } catch {
    /* empty body */
  }
  if (!res.ok) throw new ApiError(json?.error?.message || `Request failed (${res.status})`, res.status, json?.error?.details)
  return json
}

/** Uploads a file through Strapi's /upload (the same route CRM and PM use) and returns { id, url, name, mime, size }. */
export async function uploadFile(file) {
  const body = new FormData()
  body.append('files', file)
  const res = await fetch(`${API_BASE}/api/upload`, { method: 'POST', headers: authHeaders(), body })
  let json = null
  try { json = await res.json() } catch { /* empty body */ }
  if (!res.ok) throw new ApiError(json?.error?.message || `Upload failed (${res.status})`, res.status, json?.error?.details)
  const f = Array.isArray(json) ? json[0] : json?.data?.[0] || json?.data || json
  if (!f?.id) throw new ApiError('Upload failed: no file came back.', 500)
  return { id: f.id, url: f.url, name: f.name, mime: f.mime, size: f.size }
}

export const qs = (o) => {
  const p = new URLSearchParams()
  Object.entries(o || {}).forEach(([k, v]) => v !== undefined && v !== null && v !== '' && p.set(k, v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

const crud = (name) => ({
  list: (f) => request('GET', `/ads/${name}${qs(f)}`),
  create: (b) => request('POST', `/ads/${name}`, b),
  update: (id, b) => request('PUT', `/ads/${name}/${id}`, b),
  remove: (id) => request('DELETE', `/ads/${name}/${id}`),
})

export const adsApi = {
  overview: () => request('GET', '/ads/overview'),
  providers: () => request('GET', '/ads/providers'),
  accounts: {
    list: () => request('GET', '/ads/accounts'),
    discover: (provider) => request('GET', `/ads/accounts/discover${qs({ provider })}`),
    connect: (b) => request('POST', '/ads/accounts', b),
    update: (id, b) => request('PUT', `/ads/accounts/${id}`, b),
    sync: (id) => request('POST', `/ads/accounts/${id}/sync`),
    disconnect: (id) => request('DELETE', `/ads/accounts/${id}`),
  },
  campaigns: {
    ...crud('campaigns'),
    get: (id) => request('GET', `/ads/campaigns/${id}`),
    check: (id) => request('POST', `/ads/campaigns/${id}/check`),
    publish: (id) => request('POST', `/ads/campaigns/${id}/publish`),
    action: (id, action) => request('POST', `/ads/campaigns/${id}/${action}`),
  },
  creatives: crud('creatives'),
  audiences: crud('audiences'),
  reports: (f) => request('GET', `/ads/reports${qs(f)}`),
  leads: { list: (f) => request('GET', `/ads/leads${qs(f)}`), push: (ids) => request('POST', '/ads/leads/push', { ids }) },
}
