import { getApiUrl } from '@webfudge/utils'

const API_BASE = (process.env.NEXT_PUBLIC_STRAPI_URL || getApiUrl()).replace(/\/$/, '')

/**
 * Calls /api/ai/... with the signed-in user's token and active organization (the same way
 * SaasAccessGate does), so the assistant works in every app without any per-app wiring.
 * Errors carry `status` and `details` (e.g. { code: 'AI_RATE_LIMITED', resetsAt }).
 */
async function request(path, { method = 'GET', body } = {}) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('auth-token') : null
  const orgId = typeof window !== 'undefined' ? localStorage.getItem('current-org-id') : null
  let res
  try {
    res = await fetch(`${API_BASE}/api/ai${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(orgId ? { 'X-Organization-Id': orgId } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    const err = new Error("We can't reach Webfudge right now. Check your connection and try again.")
    err.status = 0
    throw err
  }
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(json?.error?.message || 'Something went wrong. Please try again.')
    err.status = res.status
    err.details = json?.error?.details || {}
    throw err
  }
  return json?.data ?? json
}

export const assistantApi = {
  /** { enabled, allowance, used, remaining, ... }; enabled is false when AI is off. */
  usage: () => request('/usage'),
  meter: () => request('/assistant/meter'),
  chat: (message, conversationId) => request('/assistant/chat', { method: 'POST', body: { message, conversationId } }),
  suggestions: () => request('/assistant/suggestions'),
  conversations: () => request('/assistant/conversations'),
  conversation: (id) => request(`/assistant/conversations/${id}`),
  remove: (id) => request(`/assistant/conversations/${id}`, { method: 'DELETE' }),
  removeAll: () => request('/assistant/conversations', { method: 'DELETE' }),
  /** The user's own actions (all states), to show where each stored proposal stands. */
  actions: () => request('/actions?status=all&limit=100'),
}

/** The three clicks on a confirm card, in the signed-in user's own name. */
export const confirmService = {
  confirm: (id) => request(`/actions/${id}/approve`, { method: 'POST' }),
  cancel: (id) => request(`/actions/${id}/reject`, { method: 'POST' }),
  undo: (id) => request(`/actions/${id}/undo`, { method: 'POST' }),
}
