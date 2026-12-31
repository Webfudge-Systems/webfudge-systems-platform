'use client'

import { useState, useEffect } from 'react'
import { IS_SAAS_PLATFORM } from '../SaasAccessGate'
import { AssistantSurface } from './Surface'
import { NexaOrb } from './NexaOrb'
import { useAssistantChat } from './useAssistantChat'
import { usePageChatActive, useAssistantUsage } from './presence'
import { ASSISTANT_NAME } from './config'

export { ASSISTANT_NAME } from './config'
export { NexaOrb } from './NexaOrb'
export { useAssistantUsage } from './presence'
export { FudgeAssistantPage } from './FudgeAssistantPage'
export { HomeModeToggle, useHomeMode } from './HomeModeToggle'
export { HomeViewSwitcher } from './HomeViewSwitcher'

/**
 * Fudge Nexa side panel + launcher, mounted once by WorkspaceLayoutContent so every app gets it.
 * SaaS only, and only when the backend has AI switched on. On the home pages the full-page AI view
 * can show the same chat; the launcher steps aside while that view is open.
 * Spec: docs/FUDGE_AI_ASSISTANT_SPEC.md
 */
export function FudgeAssistant({ app = 'crm' }) {
  const { enabled, hasAllowance } = useAssistantUsage()
  const pageActive = usePageChatActive()
  const [open, setOpen] = useState(false)
  const chat = useAssistantChat({ active: open && hasAllowance })

  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (!IS_SAAS_PLATFORM || !enabled || pageActive) return null

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Open ${ASSISTANT_NAME}`}
          title={ASSISTANT_NAME}
          className="fixed right-0 top-1/2 z-[150] flex -translate-y-1/2 items-center gap-1.5 rounded-l-card bg-ink px-2.5 py-3 text-white shadow-card transition-colors hover:bg-ink-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <NexaOrb size="sm" animate={false} label={ASSISTANT_NAME} />
        </button>
      )}
      {open && (
        <div role="dialog" aria-label={ASSISTANT_NAME} className="fixed bottom-0 right-0 top-0 z-[210] w-full border-l border-line bg-white shadow-card sm:w-[420px]">
          <AssistantSurface chat={chat} variant="panel" app={app} hasAllowance={hasAllowance} onClose={() => setOpen(false)} />
        </div>
      )}
    </>
  )
}

export default FudgeAssistant
