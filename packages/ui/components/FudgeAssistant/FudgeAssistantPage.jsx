'use client'

import { useLayoutEffect, useRef } from 'react'
import { AssistantSurface } from './Surface'
import { useAssistantChat } from './useAssistantChat'
import { useAssistantUsage, useRegisterPageChat } from './presence'

/**
 * Full-page AI view for a home page (the "AI" side of the Dashboard | AI toggle). Same chat and
 * history as the side panel. A padded card that fills the rest of the screen; chats are stored per
 * user and organization, so one started in another app is picked up here.
 */
export function FudgeAssistantPage({ app = 'crm' }) {
  useRegisterPageChat()
  const ref = useRef(null)
  // Apps pad their pages differently: measure the room left under the header and above the page
  // padding, so the card fills the screen and the window never scrolls, whichever app it is in.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const host = el.closest('main') || el.parentElement
    const measure = () => {
      let bottom = 0
      for (let a = el.parentElement; a; a = a.parentElement) {
        bottom += parseFloat(getComputedStyle(a).paddingBottom) || 0
        if (a === host) break
      }
      // Set directly (not through state): React would not re-apply values it thinks are unchanged.
      el.style.height = `${Math.max(520, window.innerHeight - el.getBoundingClientRect().top - bottom)}px`
    }
    measure()
    // The sidebar and fonts settle after first paint: measure again when the content area changes size.
    const settle = setTimeout(measure, 400)
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    if (observer) observer.observe(host)
    window.addEventListener('resize', measure)
    return () => {
      clearTimeout(settle)
      if (observer) observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])
  const { hasAllowance } = useAssistantUsage()
  const chat = useAssistantChat({ active: hasAllowance })
  return (
    <div ref={ref} style={{ height: 'calc(100vh - 8rem)' }} className="min-h-[520px] overflow-hidden rounded-card border border-line bg-white shadow-card">
      <AssistantSurface chat={chat} variant="page" app={app} hasAllowance={hasAllowance} />
    </div>
  )
}
