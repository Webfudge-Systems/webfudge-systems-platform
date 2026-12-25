'use client'

import { AssistantSurface } from './Surface'
import { useAssistantChat } from './useAssistantChat'
import { useAssistantUsage, useRegisterPageChat } from './presence'

/**
 * Full-page AI view for a home page (the "AI" side of the Dashboard | AI toggle). Same chat and
 * history as the side panel; chats are stored per user and organization, so one started in another
 * app is picked up here.
 */
export function FudgeAssistantPage({ app = 'crm' }) {
  useRegisterPageChat()
  const { hasAllowance } = useAssistantUsage()
  const chat = useAssistantChat({ active: hasAllowance })
  return (
    <div className="h-[calc(100vh-11rem)] min-h-[520px] overflow-hidden rounded-card border border-line bg-white">
      <AssistantSurface chat={chat} variant="page" app={app} hasAllowance={hasAllowance} />
    </div>
  )
}
