'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'

/**
 * Thin accent line at the top while the next page is on its way. It answers a click on any in-app
 * link at once; pages that open quickly never show it (see .fudge-route-bar).
 */
export function RouteProgress() {
  const pathname = usePathname()
  const [active, setActive] = useState(false)

  useEffect(() => setActive(false), [pathname])

  useEffect(() => {
    const onClick = (e) => {
      if (e.defaultPrevented && !e.target.closest?.('a')) return
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const link = e.target.closest?.('a[href]')
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return
      const url = new URL(link.href, window.location.href)
      if (url.origin === window.location.origin && url.pathname !== window.location.pathname) setActive(true)
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])

  // A navigation that was cancelled must not leave the line running.
  useEffect(() => {
    if (!active) return undefined
    const t = setTimeout(() => setActive(false), 10000)
    return () => clearTimeout(t)
  }, [active])

  return <div aria-hidden="true" className="fudge-route-bar" data-active={active ? '' : undefined} />
}
