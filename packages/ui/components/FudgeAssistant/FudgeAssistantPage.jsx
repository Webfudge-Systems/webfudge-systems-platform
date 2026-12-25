'use client'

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
  const { hasAllowance } = useAssistantUsage()
  const chat = useAssistantChat({ active: hasAllowance })
  return (
    <div className="-mx-4 -mb-24 !mt-0 h-[calc(100vh-5rem)] min-h-[520px] overflow-hidden border-t border-line bg-white md:-mx-6">
      <AssistantSurface chat={chat} variant="page" app={app} hasAllowance={hasAllowance} />
    </div>
  )
}
