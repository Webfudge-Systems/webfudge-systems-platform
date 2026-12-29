import { getApiUrl, resolveMediaUrl } from '@webfudge/utils'

// Minimal authenticated client for the Strapi API (same token + org keys @webfudge/auth stores).
export const API_BASE = getApiUrl()

function authHeaders() {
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

async function read(res, fallback) {
  let json = null
  try {
    json = await res.json()
  } catch {
    /* empty body */
  }
  if (!res.ok) throw new ApiError(json?.error?.message || `${fallback} (${res.status})`, res.status, json?.error?.details)
  return json
}

export async function request(method, path, body) {
  const res = await fetch(`${API_BASE}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return read(res, 'Request failed')
}

/** Uploads a file through Strapi's /upload (the same route Grow and Work use): { id, url }. */
export async function uploadFile(file) {
  const body = new FormData()
  body.append('files', file)
  const json = await read(await fetch(`${API_BASE}/api/upload`, { method: 'POST', headers: authHeaders(), body }), 'Upload failed')
  const f = Array.isArray(json) ? json[0] : json?.data?.[0] || json?.data || json
  if (!f?.id) throw new ApiError('Upload failed: no file came back.', 500)
  return { id: f.id, url: f.url }
}
export const fileUrl = (url) => resolveMediaUrl(url, API_BASE)

const qs = (o) => {
  const p = new URLSearchParams()
  Object.entries(o || {}).forEach(([k, v]) => v !== undefined && v !== null && v !== '' && p.set(k, v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

/** People endpoints answer { data }; these return the data itself. */
const call = (method, path, body) => request(method, `/people${path}`, body).then((r) => r?.data)
const get = (path, q) => call('GET', `${path}${qs(q)}`)
const post = (path, body = {}) => call('POST', path, body)
const crud = (name) => ({
  list: (q) => get(`/${name}`, q),
  create: (b) => post(`/${name}`, b),
  update: (id, b) => call('PUT', `/${name}/${id}`, b),
  remove: (id) => call('DELETE', `/${name}/${id}`),
  /** Creates, or updates when there is an id. */
  save: (id, b) => (id ? call('PUT', `/${name}/${id}`, b) : post(`/${name}`, b)),
})

export const peopleApi = {
  me: () => get('/me'),
  overview: () => get('/overview'),
  signals: () => get('/signals'),
  approvals: () => get('/approvals'),
  decide: (items, action, note) => post('/approvals/decide', { items, action, note }),
  settings: { get: () => get('/settings'), save: (b) => call('PUT', '/settings', b) },
  employees: {
    ...crud('employees'),
    get: (id) => get(`/employees/${id}`),
    reveal: (id) => post(`/employees/${id}/reveal`),
    invite: (id) => post(`/employees/${id}/invite`),
    work: (id) => get(`/employees/${id}/work`),
    salaries: (id) => get(`/employees/${id}/salaries`),
    startExit: (id, b) => post(`/employees/${id}/exit`, b),
    completeExit: (id, b) => post(`/employees/${id}/exit/complete`, b),
    importable: () => get('/import'),
    importTeam: (userIds) => post('/import', { userIds }),
  },
  checklists: { list: (q) => get('/checklists', q), toggle: (id, key, done) => post(`/checklists/${id}/toggle`, { key, done }) },
  attendance: {
    register: (q) => get('/attendance', q),
    checkIn: (at) => post('/attendance/check-in', at),
    checkOut: (at) => post('/attendance/check-out', at),
    mark: (b) => post('/attendance/mark', b),
    requests: (q) => get('/attendance/requests', q),
    request: (b) => post('/attendance/requests', b),
  },
  leave: {
    list: (q) => get('/leave', q),
    balances: (employee) => get('/leave/balances', { employee }),
    calendar: (month) => get('/leave/calendar', { month }),
    request: (b) => post('/leave', b),
    cancel: (id) => post(`/leave/${id}/cancel`),
  },
  salaries: { list: () => get('/salaries'), preview: (b) => post('/salaries/preview', b), set: (b) => post('/salaries', b) },
  runs: {
    list: () => get('/runs'),
    get: (id) => get(`/runs/${id}`),
    create: (month) => post('/runs', { month }),
    recalculate: (id) => post(`/runs/${id}/recalculate`),
    approve: (id) => post(`/runs/${id}/approve`),
    paid: (id) => post(`/runs/${id}/paid`),
    remove: (id) => call('DELETE', `/runs/${id}`),
    export: (id, kind) => get(`/runs/${id}/export/${kind}`),
  },
  payslips: { list: (employee) => get('/payslips', { employee }), get: (id) => get(`/payslips/${id}`) },
  policies: { ...crud('policies'), acknowledge: (id) => post(`/policies/${id}/acknowledge`) },
  tickets: { ...crud('tickets'), reply: (id, b) => post(`/tickets/${id}/reply`, b) },
  reviews: { ...crud('reviews'), write: (id, b) => post(`/reviews/${id}/write`, b) },
  letters: { ...crud('letters'), draft: (b) => post('/letters/draft', b) },
  assets: crud('assets'),
  shifts: crud('shifts'),
  holidays: crud('holidays'),
  leaveTypes: crud('leave-types'),
  expenses: crud('expenses'),
  kudos: crud('kudos'),
  documents: crud('documents'),
  adjustments: crud('adjustments'),
}

const flat = (r) => (r?.data || []).map((x) => ({ id: x.id, name: x.name ?? x.attributes?.name }))
/** Shared Fudge OS lists. Projects need Fudge Work, so callers check `apps.pm` first. */
export const listDepartments = () => request('GET', '/departments?pagination[pageSize]=200&sort=name:asc').then(flat)
export const listProjects = () => request('GET', '/projects?pagination[pageSize]=200&sort=name:asc').then(flat)
