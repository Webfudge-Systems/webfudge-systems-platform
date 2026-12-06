import { getApiUrl } from '@webfudge/utils'
// Chatbot flows API (C13). Manager+ on the server too.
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

export const listFlows = () => call('GET', '/connect-flow/flows')
export const createFlow = (body) => call('POST', '/connect-flow/flows', body)
export const getFlow = (id) => call('GET', `/connect-flow/flows/${id}`)
export const saveFlow = (id, body) => call('PUT', `/connect-flow/flows/${id}`, body)
export const deleteFlow = (id) => call('DELETE', `/connect-flow/flows/${id}`)
export const publishFlow = (id) => call('POST', `/connect-flow/flows/${id}/publish`)
export const unpublishFlow = (id) => call('POST', `/connect-flow/flows/${id}/unpublish`)
export const flowSessions = (id) => call('GET', `/connect-flow/flows/${id}/sessions`)
export const flowTemplates = () => call('GET', '/connect-flow/templates')
export const flowFields = () => call('GET', '/connect-flow/fields')
export const testFlow = (body) => call('POST', '/connect-flow/test', body)
export const flowAgents = () => call('GET', '/inbox/agents')
