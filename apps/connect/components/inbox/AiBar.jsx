'use client'

import { useEffect, useState } from 'react'
import { Button } from '@webfudge/ui'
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
        <div className="rounded-ctl border border-sky-soft bg-sky-soft px-3 py-2 text-sm text-violet-900">
          <p className="mb-1 flex items-center gap-1 text-[11px] font-medium"><Sparkles className="h-3 w-3" aria-hidden="true" />AI draft · {Math.round((draft.confidence || 0) * 100)}% confident{draft.sources?.length ? ` · ${draft.sources.map((x) => x.title).join(', ')}` : ''}</p>
          <p className="whitespace-pre-wrap">{draft.text}</p>
          <div className="mt-1.5 flex gap-2">
            <Button onClick={() => onUse(draft.text)} variant="ghost" rounded="pill" size="sm">Use draft</Button>
            <Button onClick={() => setDismissed(draft.at)} variant="ghost" rounded="pill" size="sm">Dismiss</Button>
          </div>
        </div>
      ) : null}
      {s.handler === 'ai' ? (
        <p className="flex items-center gap-2 text-xs text-sky-ink"><Bot className="h-3.5 w-3.5" aria-hidden="true" />AI agent is handling this chat.<Button onClick={() => set('human')} variant="ghost" rounded="pill" size="sm">Take over</Button></p>
      ) : s.handler === 'human' && s.handoff ? (
        <p className="flex items-center gap-2 text-xs text-ink-2"><Bot className="h-3.5 w-3.5" aria-hidden="true" />AI handed off ({REASONS[s.handoff.reason] || s.handoff.reason}).<Button onClick={() => set('ai')} variant="ghost" rounded="pill" size="sm">Give back to AI</Button></p>
      ) : null}
    </div>
  )
}
