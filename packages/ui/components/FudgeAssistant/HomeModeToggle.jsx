'use client'

import { useCallback, useEffect, useState } from 'react'
import { HomeViewSwitcher } from './HomeViewSwitcher'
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

const HOME_MODES = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'ai', label: 'AI' },
]

/**
 * The Dashboard | AI switch for home headers. Renders nothing when the assistant is not available
 * (Internal, AI off).
 */
export function HomeModeToggle({ mode, onChange, available = true, className }) {
  if (!available) return null
  return <HomeViewSwitcher aria-label="Home view" views={HOME_MODES} activeId={mode} onChange={onChange} className={className} />
}
