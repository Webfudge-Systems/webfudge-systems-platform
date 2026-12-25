'use client'

import { useCallback, useEffect, useState } from 'react'
import { clsx } from 'clsx'
import { useAssistantUsage } from './presence'

const KEY = 'fudge.home.mode'

/** "dashboard" | "ai", remembered per app. `ai` only when the assistant exists for this user. */
export function useHomeMode() {
  const { enabled } = useAssistantUsage()
  const [mode, setModeState] = useState('dashboard')
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === 'ai') setModeState('ai')
    } catch {
      /* private mode: default is fine */
    }
  }, [])
  const setMode = useCallback((next) => {
    setModeState(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      /* ignore */
    }
  }, [])
  return { mode: enabled ? mode : 'dashboard', setMode, available: enabled }
}

/**
 * The Dashboard | AI switch for home headers, styled like the CRM view switcher. Renders nothing
 * when the assistant is not available (Internal, AI off).
 */
export function HomeModeToggle({ mode, onChange, available = true, className = '' }) {
  if (!available) return null
  const items = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'ai', label: 'AI' },
  ]
  return (
    <div role="tablist" aria-label="Home view" className={clsx('inline-flex shrink-0 flex-nowrap items-center gap-0.5 rounded-pill border border-line bg-canvas p-1', className)}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={mode === item.id}
          onClick={() => onChange(item.id)}
          className={clsx('whitespace-nowrap rounded-pill px-3.5 py-1.5 text-xs font-semibold transition-colors duration-200', mode === item.id ? 'bg-accent text-white' : 'text-ink-2 hover:bg-white hover:text-ink')}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
