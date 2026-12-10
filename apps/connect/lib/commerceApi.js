import { getApiUrl } from '@webfudge/utils'
// Connect commerce API (C16): catalog, carts / orders, UPI payment requests. Sending: any role. Catalog edits: Manager+. Settings: Admin+ (enforced on the server too).
const API = (process.env.NEXT_PUBLIC_STRAPI_URL || getApiUrl()).replace(/\/+$/, '')
const BASE = API.replace(/\/api$/, '')

async function call(method, path, body) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('auth-token') || localStorage.getItem('strapi_token') : null
  const org = typeof window !== 'undefined' ? localStorage.getItem('current-org-id') : null
  const res = await fetch(`${BASE}/api/connect-commerce${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': org } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(json?.error?.message || `Request failed (${res.status})`), { status: res.status, code: json?.error?.details?.code })
  return json.data
}

export const getSettings = () => call('GET', '/settings')
export const saveSettings = (b) => call('PUT', '/settings', b)
export const listCatalog = () => call('GET', '/catalog')
export const createItem = (b) => call('POST', '/catalog', b)
export const saveItem = (id, b) => call('PUT', `/catalog/${id}`, b)
export const deleteItem = (id) => call('DELETE', `/catalog/${id}`)
export const syncGrow = () => call('POST', '/catalog/sync-grow')
export const pushCatalog = () => call('POST', '/catalog/push')
export const listOrders = (params = {}) => call('GET', `/orders${Object.keys(params).length ? `?${new URLSearchParams(params)}` : ''}`)
export const createOrder = (b) => call('POST', '/orders', b)
export const cancelOrder = (id) => call('POST', `/orders/${id}/cancel`)
export const sendSummary = (id) => call('POST', `/orders/${id}/send-summary`)
export const requestPayment = (id) => call('POST', `/orders/${id}/request-payment`)
export const sendProducts = (conversationId, retailerIds, body) => call('POST', `/conversations/${conversationId}/send-products`, { retailerIds, ...(body ? { body } : {}) })

export { inr, ORDER_STATUS, previewTotal } from './commerce'
