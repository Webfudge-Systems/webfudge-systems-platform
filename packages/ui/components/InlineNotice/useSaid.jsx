'use client'

import { useCallback, useEffect, useState } from 'react'
import { InlineNotice } from './InlineNotice'

/** Short result of an action, shown in the corner: const [note, say] = useSaid(); say('Saved.') or say(error). */
export function useSaid() {
  const [said, setSaid] = useState(null)
  const say = useCallback((what) => setSaid(what instanceof Error ? { tone: 'error', text: what.message || 'That did not work. Please try again.' } : { tone: 'success', text: what }), [])
  useEffect(() => {
    if (!said) return undefined
    const t = setTimeout(() => setSaid(null), said.tone === 'error' ? 9000 : 5000)
    return () => clearTimeout(t)
  }, [said])
  return [said?.text ? <InlineNotice key="said" floating tone={said.tone}>{said.text}</InlineNotice> : null, say]
}
