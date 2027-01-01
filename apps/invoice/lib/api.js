import { authService } from '@webfudge/auth'
import { resolveMediaUrl, uploadFileToStrapi } from '@webfudge/utils'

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

/** Every row of a list, page by page, so counts and totals are right. */
async function listAll(path, params = {}, pageSize = 200) {
  const page = (n) => request(path, { params: { 'pagination[pageSize]': pageSize, 'pagination[page]': n, ...params } })
  const first = await page(1)
  const pages = Math.min(first?.meta?.pagination?.pageCount || 1, 50)
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => page(i + 2)))
  return [first, ...rest].flatMap((r) => r?.data || [])
}

export const invoicesApi = {
  all: (params) => listAll('/invoices', { sort: 'invoiceDate:desc', ...params }),
  /** A sentence about the work, back as { customer, lines, dueDays, discount, notes }. */
  draftFromText: (text) => request('/invoices/draft-from-text', { method: 'POST', body: { text } }).then((r) => r.data),
}
export const paymentsApi = { all: () => listAll('/invoice-payments', { sort: 'paidOn:desc' }, 500) }
export const reportsApi = { summary: () => request('/invoice-reports/summary').then((r) => r.data) }
export const recurringApi = {
  all: () => listAll('/invoice-recurrings', { sort: 'nextRunOn:asc' }, 500),
  save: (id, body) => request(`/invoice-recurrings${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body }),
  remove: (id) => request(`/invoice-recurrings/${id}`, { method: 'DELETE' }),
  runDue: () => request('/invoice-recurrings/run-due', { method: 'POST' }).then((r) => r.data),
}
/** The same product list Fudge Grow uses. */
export const productsApi = {
  list: () => request('/crm-products').then((r) => r.data || []),
  create: (body) => request('/crm-products', { method: 'POST', body }).then((r) => r.data),
  update: (id, body) => request(`/crm-products/${id}`, { method: 'PUT', body }).then((r) => r.data),
  remove: (id) => request(`/crm-products/${id}`, { method: 'DELETE' }),
}

/** Uploads a picture and returns its full address. */
export async function uploadImage(file) {
  const post = async (path, form) => {
    const token = authService.getToken()
    const res = await fetch(`${API_BASE}/api${path}`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form })
    const json = await res.json().catch(() => null)
    if (!res.ok) throw new ApiError(json?.error?.message || 'Could not upload the file', res.status)
    return json
  }
  return resolveMediaUrl(await uploadFileToStrapi(file, { post }), API_BASE)
}
