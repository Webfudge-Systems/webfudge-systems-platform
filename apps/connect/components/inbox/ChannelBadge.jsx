'use client'

import { useEffect, useState } from 'react'
import { CHANNEL_META, channelLabel, META_TYPES } from '../../lib/channels'
import { request } from '../../lib/api'

/** Small coloured label for the channel a conversation is on (WhatsApp, Instagram, Messenger, ...). */
export function ChannelBadge({ type }) {
  if (!type) return null
  return <span className={`rounded px-1.5 text-[10px] font-medium ${CHANNEL_META[type]?.cls || CHANNEL_META.email.cls}`}>{channelLabel(type)}</span>
}

/** Meta's 24-hour rule, shown above the composer for Instagram / Messenger threads. Renders nothing when the window is comfortably open. */
export function MetaWindowNotice({ conv, refreshKey }) {
  const type = conv?.channel?.type
  const [w, setW] = useState(null)
  useEffect(() => {
    setW(null)
    if (!META_TYPES.includes(type)) return
    let live = true
    request('GET', `/connect-meta/conversations/${conv.id}/window`).then((r) => live && setW(r.data)).catch(() => {})
    return () => { live = false }
  }, [conv?.id, type, refreshKey])
  if (!w?.applicable) return null
  if (!w.open) return <p role="status" className="mb-1.5 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">The Meta messaging window is closed. You can reply once {channelLabel(type)} contact messages you again.</p>
  if (w.mode === 'human_agent') return <p role="status" className="mb-1.5 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">The 24-hour window has passed. Your reply goes out with Meta's human-agent tag; you can reply until {new Date(w.expiresAt).toLocaleString()}. Automated replies are paused.</p>
  return null
}
