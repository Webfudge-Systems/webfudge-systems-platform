'use client'

import { useEffect, useState } from 'react'
import { assistantApi } from './assistantApi'
import { IS_SAAS_PLATFORM } from '../SaasAccessGate'

/**
 * Two places can show the chat: the side panel (every page) and the full-page AI view (home).
 * While the full page is on screen the side panel's launcher steps aside so there is only one chat.
 */
let pageCount = 0
const listeners = new Set()
const notify = () => listeners.forEach((fn) => fn(pageCount > 0))

export function usePageChatActive() {
  const [active, setActive] = useState(pageCount > 0)
  useEffect(() => {
    listeners.add(setActive)
    return () => listeners.delete(setActive)
  }, [])
  return active
}

/** Call from the full-page view while it is mounted. */
export function useRegisterPageChat() {
  useEffect(() => {
    pageCount += 1
    notify()
    return () => {
      pageCount -= 1
      notify()
    }
  }, [])
}

/** { ready, enabled, allowance }: whether the assistant exists for this deployment, user and plan. SaaS only. */
let usagePromise = null
export function useAssistantUsage() {
  const [usage, setUsage] = useState(null)
  useEffect(() => {
    if (!IS_SAAS_PLATFORM || typeof window === 'undefined' || !localStorage.getItem('auth-token')) return
    let cancelled = false
    usagePromise = usagePromise || assistantApi.usage().catch(() => ({ enabled: false }))
    usagePromise.then((u) => !cancelled && setUsage(u))
    return () => {
      cancelled = true
    }
  }, [])
  return { ready: usage !== null, enabled: Boolean(usage?.enabled), hasAllowance: Boolean(usage?.enabled && Number(usage.allowance) > 0) }
}
