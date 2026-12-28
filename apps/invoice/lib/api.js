import { authService } from '@webfudge/auth'

const API_BASE = (
  process.env.NEXT_PUBLIC_STRAPI_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === 'production' ? 'https://api.webfudge.in' : 'http://localhost:1338')
).replace(/\/$/, '')

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

export async function request(path, { method = 'GET', body, params } = {}) {
  const token = authService.getToken()
  const qs = params
    ? '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)])).toString()
    : ''
  const res = await fetch(`${API_BASE}/api${path}${qs}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify({ data: body }) : undefined,
    cache: 'no-store',
  })
  let json = null
  try { json = await res.json() } catch { json = null }
  if (!res.ok) throw new ApiError(json?.error?.message || `Request failed (${res.status})`, res.status)
  return json
}

/** Standard CRUD wrapper for a Strapi collection exposed at /api/<plural>. */
function resource(plural) {
  return {
    list: (params) => request(`/${plural}`, { params: { 'pagination[pageSize]': 200, ...params } }),
    get: (id, params) => request(`/${plural}/${id}`, { params }),
    create: (body) => request(`/${plural}`, { method: 'POST', body }),
    update: (id, body) => request(`/${plural}/${id}`, { method: 'PUT', body }),
    remove: (id) => request(`/${plural}/${id}`, { method: 'DELETE' }),
  }
}

export const invoicesApi = {
  ...resource('invoices'),
  nextNumber: () => request('/invoices/next-number'),
  duplicate: (id) => request(`/invoices/${id}/duplicate`, { method: 'POST' }),
  send: (id, body) => request(`/invoices/${id}/send`, { method: 'POST', body: body || {} }),
  addPayment: (id, body) => request(`/invoices/${id}/payments`, { method: 'POST', body }),
  removePayment: (id, paymentId) => request(`/invoices/${id}/payments/${paymentId}`, { method: 'DELETE' }),
}
export const customersApi = resource('invoice-customers')
export const itemsApi = resource('invoice-items')
export const paymentsApi = { list: (params) => request('/invoice-payments', { params: { 'pagination[pageSize]': 200, populate: 'invoice', ...params } }) }
export const recurringApi = { ...resource('invoice-recurrings'), runDue: () => request('/invoice-recurrings/run-due', { method: 'POST' }) }
export const settingsApi = {
  get: () => request('/invoice-settings/me'),
  save: (body) => request('/invoice-settings/me', { method: 'PUT', body }),
}
export const reportsApi = { summary: () => request('/invoice-reports/summary') }
