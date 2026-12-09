import { IS_SAAS_PLATFORM } from '@webfudge/ui'

/**
 * Placeholder / fake screens hidden from paying SaaS customers until the real feature ships (ticket GF3).
 * Internal deployment is unchanged. Remove an entry when its feature ticket lands:
 * Send WhatsApp → Connect. (Log Call became real in G17: SaaS links to /calls.) (/automations is real since P6; the workflow engine is SaaS-only,
 * so the Internal sidebar no longer links to it.)
 * (Unhidden: /analytics — real analytics shipped in G15; /settings — real Grow settings shipped in GF4.)
 */
const HIDDEN_PREFIXES = ['/coming-soon']

/** Exact paths that should send SaaS users somewhere useful instead. */
const REDIRECTS = { '/clients': '/clients/accounts' }

function pathOf(href) {
  return String(href || '').split('?')[0].split('#')[0]
}

/** True when this link/route must not be shown in the SaaS build. */
export function isHiddenInSaas(href) {
  if (!IS_SAAS_PLATFORM || !href) return false
  const path = pathOf(href)
  return HIDDEN_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))
}

/** Where to send a SaaS user who lands on a hidden route, or null to stay. */
export function saasRedirectFor(pathname) {
  if (!IS_SAAS_PLATFORM) return null
  const path = pathOf(pathname)
  if (REDIRECTS[path]) return REDIRECTS[path]
  return isHiddenInSaas(path) ? '/' : null
}
