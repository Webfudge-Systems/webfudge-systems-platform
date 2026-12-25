'use client'

import { useLayoutEffect, useRef } from 'react'
import { AssistantSurface } from './Surface'
import { useAssistantChat } from './useAssistantChat'
import { useAssistantUsage, useRegisterPageChat } from './presence'

/**
 * Full-page AI view for a home page (the "AI" side of the Dashboard | AI toggle). Same chat and
 * history as the side panel. Full-bleed: it cancels the page padding so the chat fills the content area; chats are stored per user and organization, so one started in another
 * app is picked up here.
 */
export function FudgeAssistantPage({ app = 'crm' }) {
  useRegisterPageChat()
  const ref = useRef(null)
  // Apps pad their pages differently: measure the room left under the header and the page gutter,
  // so the chat touches the edges and the window never scrolls, whichever app it is in.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const measure = () => {
      // Measure without our own margins, then bleed out to the edges of the content area (<main>).
      el.style.marginLeft = '0px'
      el.style.marginRight = '0px'
      const host = el.closest('main') || el.parentElement
      const h = host.getBoundingClientRect()
      const e = el.getBoundingClientRect()
      let bottom = 0
      for (let a = el.parentElement; a; a = a.parentElement) {
        bottom += parseFloat(getComputedStyle(a).paddingBottom) || 0
        if (a === host) break
      }
      // Set directly (not through state): React would not re-apply values it thinks are unchanged.
      el.style.height = `${Math.max(520, window.innerHeight - e.top)}px`
      el.style.marginLeft = `${-Math.max(0, e.left - h.left - host.clientLeft)}px`
      el.style.marginRight = `${-Math.max(0, h.left + host.clientLeft + host.clientWidth - e.right)}px`
      el.style.marginBottom = `${-bottom}px`
    }
    measure()
    // The sidebar and fonts settle after first paint: measure again when the content area changes size.
    const settle = setTimeout(measure, 400)
    const host = el.closest('main') || el.parentElement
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
    <div ref={ref} style={{ height: 'calc(100vh - 8rem)' }} className="min-h-[520px] overflow-hidden border-t border-line bg-white">
      <AssistantSurface chat={chat} variant="page" app={app} hasAllowance={hasAllowance} />
    </div>
  )
}
