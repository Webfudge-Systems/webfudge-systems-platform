import { getApiUrl } from '@webfudge/utils'
// Minimal authenticated client for the Strapi API (same token + org keys @webfudge/auth stores).
export const API_BASE =
  getApiUrl()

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

const qs = (o) => {
  const p = new URLSearchParams()
  Object.entries(o || {}).forEach(([k, v]) => v !== undefined && v !== null && v !== '' && p.set(k, v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

// C8: broadcast campaigns (Manager+)
export const broadcastsApi = {
  list: (page) => request('GET', `/connect-broadcasts${qs({ page })}`),
  get: (id) => request('GET', `/connect-broadcasts/${id}`),
  create: (b) => request('POST', '/connect-broadcasts', b),
  preview: (b) => request('POST', '/connect-broadcasts/preview', b),
  savedViews: () => request('GET', '/connect-broadcasts/saved-views'),
  send: (id) => request('POST', `/connect-broadcasts/${id}/send`),
  schedule: (id, scheduledAt) => request('POST', `/connect-broadcasts/${id}/schedule`, { scheduledAt }),
  action: (id, action) => request('POST', `/connect-broadcasts/${id}/${action}`),
  remove: (id) => request('DELETE', `/connect-broadcasts/${id}`),
  recipients: (id, params) => request('GET', `/connect-broadcasts/${id}/recipients${qs(params)}`),
}

export const inboxApi = {
  conversations: (filters) => request('GET', `/conversations${qs({ pageSize: 50, ...filters })}`),
  conversation: (id) => request('GET', `/conversations/${id}`),
  messages: (id, before) => request('GET', `/conversations/${id}/messages${qs({ before, pageSize: 30 })}`),
  send: (id, text) => request('POST', `/conversations/${id}/messages`, { type: 'text', body: text }),
  sendTemplate: (id, template) => request('POST', `/conversations/${id}/messages`, { type: 'template', template }), // C5: WhatsApp outside the 24h window
  assign: (id, userId) => request('PUT', `/conversations/${id}/assign`, { userId }),
  setStatus: (id, status) => request('PUT', `/conversations/${id}/status`, { status }),
  setTags: (id, tags) => request('PUT', `/conversations/${id}/tags`, { tags }),
  markRead: (id) => request('POST', `/conversations/${id}/read`),
  channels: () => request('GET', '/channels'),
  agents: () => request('GET', '/inbox/agents'),
  counts: () => request('GET', '/inbox/counts'),
  settings: () => request('GET', '/inbox/settings'),
  saveSettings: (s) => request('PUT', '/inbox/settings', s),
  notes: (id) => request('GET', `/inbox/conversations/${id}/notes`),
  addNote: (id, text) => request('POST', `/inbox/conversations/${id}/notes`, { body: text }),
  context: (id) => request('GET', `/inbox/conversations/${id}/context`),
  canned: () => request('GET', '/inbox/canned'),
  renderCanned: (id, text) => request('POST', `/inbox/conversations/${id}/render-canned`, { body: text }),
  presence: (id, mode) => request('POST', `/inbox/conversations/${id}/presence`, { mode }),
  // C9: Inbox is the CRM
  crmCreateLead: (id) => request('POST', `/inbox/conversations/${id}/crm/lead`),
  crmCreateDeal: (id) => request('POST', `/inbox/conversations/${id}/crm/deal`),
  crmLink: (id, target) => request('POST', `/inbox/conversations/${id}/crm/link`, target),
  crmSearch: (q) => request('GET', `/inbox/crm-sync/search${qs({ q })}`),
  crmSettings: () => request('GET', '/inbox/crm-sync/settings'),
  saveCrmSettings: (s) => request('PUT', '/inbox/crm-sync/settings', s),
}

/** Minimal Strapi client for Connect (same auth + X-Organization-Id convention as the other apps). */
const BASE = getApiUrl()

export async function api(path, { method = 'GET', body } = {}) {
  const token = localStorage.getItem('auth-token')
  const org = localStorage.getItem('current-org-id')
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...(org && { 'X-Organization-Id': org }) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error?.message || `Request failed (${res.status})`)
  return json.data
}

/** Inbox analytics (C19). Manager / Admin / Owner only, enforced by the server. */
/** Click-to-WhatsApp ads report (C17). Manager / Admin / Owner only, enforced by the server. */
export const ctwaApi = {
  report: (f) => request('GET', `/connect-ctwa/report${qs(f)}`),
}

export const analyticsApi = {
  summary: (f) => request('GET', `/connect-analytics/summary${qs(f)}`),
  timeseries: (f) => request('GET', `/connect-analytics/timeseries${qs(f)}`),
  agents: (f) => request('GET', `/connect-analytics/agents${qs(f)}`),
}
