// Realtime over the backend's SSE stream. fetch-based (EventSource can't send auth headers), with backoff reconnect.
import { API_BASE, authHeaders } from './api.js'

/** Incrementally parses an SSE byte stream into {event, data}. Pure + testable. */
export function createSseParser(onEvent) {
  let buf = ''
  return (chunk) => {
    buf += chunk
    let i
    while ((i = buf.indexOf('\n\n')) !== -1) {
      const block = buf.slice(0, i)
      buf = buf.slice(i + 2)
      let event = 'message'
      const data = []
      for (const line of block.split('\n')) {
        if (line.startsWith(':')) continue
        if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) data.push(line.slice(5).trim())
      }
      if (!data.length) continue
      try {
        onEvent({ event, data: JSON.parse(data.join('\n')) })
      } catch {
        /* ignore malformed */
      }
    }
  }
}

export const backoffMs = (attempt) => Math.min(30000, 1000 * 2 ** Math.min(attempt, 5))

/** @returns {() => void} stop. onStatus('live'|'reconnecting'). onOpen fires on every (re)connect so callers can resync. */
export function connectStream({ onEvent, onStatus, onOpen }) {
  let stopped = false
  let ctrl
  let attempt = 0
  let timer
  const run = async () => {
    ctrl = new AbortController()
    try {
      const res = await fetch(`${API_BASE}/api/conversations/stream`, { headers: { Accept: 'text/event-stream', ...authHeaders() }, signal: ctrl.signal })
      if (!res.ok || !res.body) throw new Error(`stream ${res.status}`)
      attempt = 0
      onStatus?.('live')
      onOpen?.()
      const parse = createSseParser(({ event, data }) => event !== 'ready' && onEvent(data))
      const reader = res.body.getReader()
      const dec = new TextDecoder()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        parse(dec.decode(value, { stream: true }))
      }
    } catch {
      /* fall through to reconnect */
    }
    if (stopped) return
    onStatus?.('reconnecting')
    timer = setTimeout(run, backoffMs(attempt++))
  }
  run()
  return () => {
    stopped = true
    clearTimeout(timer)
    ctrl?.abort()
  }
}
