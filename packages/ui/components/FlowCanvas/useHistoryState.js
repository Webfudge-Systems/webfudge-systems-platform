'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

const LIMIT = 80
const MERGE_MS = 700

/**
 * State with undo and redo. `set(next, key)` records a step; quick edits with the same key (typing in one
 * field) count as one step. `reset(value)` starts over with no history. Ctrl/Cmd+Z works outside text fields.
 */
export function useHistoryState(initial) {
  const [h, setH] = useState({ past: [], now: initial, next: [] })
  const last = useRef({ key: null, at: 0 })

  const set = useCallback((update, key = null) => {
    const t = Date.now()
    const merge = key && last.current.key === key && t - last.current.at < MERGE_MS
    last.current = { key, at: t }
    setH((s) => {
      const now = typeof update === 'function' ? update(s.now) : update
      if (now === s.now) return s
      return { past: merge && s.past.length ? s.past : [...s.past, s.now].slice(-LIMIT), now, next: [] }
    })
  }, [])
  const undo = useCallback(() => {
    last.current = { key: null, at: 0 }
    setH((s) => (s.past.length ? { past: s.past.slice(0, -1), now: s.past[s.past.length - 1], next: [s.now, ...s.next] } : s))
  }, [])
  const redo = useCallback(() => {
    last.current = { key: null, at: 0 }
    setH((s) => (s.next.length ? { past: [...s.past, s.now], now: s.next[0], next: s.next.slice(1) } : s))
  }, [])
  const reset = useCallback((value) => setH({ past: [], now: value, next: [] }), [])

  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.target?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      const k = e.key.toLowerCase()
      if (k === 'z' || k === 'y') {
        e.preventDefault()
        if (k === 'y' || e.shiftKey) redo()
        else undo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  return { value: h.now, set, reset, undo, redo, canUndo: h.past.length > 0, canRedo: h.next.length > 0 }
}
