'use client'

import { useEffect, useState } from 'react'
import { Bot, Sparkles } from 'lucide-react'
import { aiAgentApi } from '../../lib/aiAgentApi'

const REASONS = {
  no_knowledge: 'no matching knowledge', cannot_answer: 'it could not answer', low_confidence: 'low confidence', max_turns: 'turn limit reached',
  refused_topic: 'a refused topic', price_not_in_knowledge: 'price not in the knowledge base', credits_exhausted: 'AI credits used up', ai_error: 'AI error',
}

/** C14: shows the AI agent state of a conversation: draft to use, who is handling it, take over / give back. */
export default function AiBar({ conv, count, onUse }) {
  const [s, setS] = useState(null)
  const [dismissed, setDismissed] = useState(null)
  const load = () => aiAgentApi.conversation(conv.id).then(setS).catch(() => setS(null))
  useEffect(() => { setS(null); load() }, [conv.id, count]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!s || (!s.handler && !s.draft)) return null
  const set = (h) => aiAgentApi.setHandler(conv.id, h).then(load).catch(() => {})
  const draft = s.draft && dismissed !== s.draft.at ? s.draft : null
  return (
    <div className="mb-1.5 space-y-1.5" data-testid="ai-bar">
      {draft ? (
        <div className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-900 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-100">
          <p className="mb-1 flex items-center gap-1 text-[11px] font-medium"><Sparkles className="h-3 w-3" aria-hidden="true" />AI draft · {Math.round((draft.confidence || 0) * 100)}% confident{draft.sources?.length ? ` · ${draft.sources.map((x) => x.title).join(', ')}` : ''}</p>
          <p className="whitespace-pre-wrap">{draft.text}</p>
          <div className="mt-1.5 flex gap-2">
            <button onClick={() => onUse(draft.text)} className="rounded-md bg-violet-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-violet-700">Use draft</button>
            <button onClick={() => setDismissed(draft.at)} className="rounded-md px-2.5 py-1 text-xs text-violet-800 hover:bg-violet-100 dark:text-violet-200 dark:hover:bg-violet-900">Dismiss</button>
          </div>
        </div>
      ) : null}
      {s.handler === 'ai' ? (
        <p className="flex items-center gap-2 text-xs text-violet-700 dark:text-violet-300"><Bot className="h-3.5 w-3.5" aria-hidden="true" />AI agent is handling this chat.<button onClick={() => set('human')} className="font-medium underline">Take over</button></p>
      ) : s.handler === 'human' && s.handoff ? (
        <p className="flex items-center gap-2 text-xs text-gray-500"><Bot className="h-3.5 w-3.5" aria-hidden="true" />AI handed off ({REASONS[s.handoff.reason] || s.handoff.reason}).<button onClick={() => set('ai')} className="font-medium underline">Give back to AI</button></p>
      ) : null}
    </div>
  )
}
