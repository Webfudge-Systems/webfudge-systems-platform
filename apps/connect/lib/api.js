/** Minimal Strapi client for Connect (same auth + X-Organization-Id convention as the other apps). */
const BASE = process.env.NEXT_PUBLIC_API_URL || (process.env.NODE_ENV === 'production' ? 'https://api.webfudge.in' : 'http://localhost:1338')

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
