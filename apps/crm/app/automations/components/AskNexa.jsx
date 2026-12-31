'use client';

import { useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { Button, NexaOrb, Textarea } from '@webfudge/ui';

/** Say what you want in plain words. Used on the list ("start with Nexa") and beside the canvas ("change it"). */
export default function AskNexa({ busy = false, state, title, placeholder, ideas = [], onAsk, compact = false, autoFocus = false }) {
  const [text, setText] = useState('');
  const send = (value) => {
    const say = String(value ?? text).trim();
    if (!say || busy) return;
    setText('');
    onAsk(say);
  };
  return (
    <div>
      <div className="flex items-center gap-3">
        <NexaOrb size={compact ? 'sm' : 44} state={state || (busy ? 'thinking' : 'idle')} />
        <p className="min-w-0 flex-1 text-sm font-medium text-ink">{title}</p>
      </div>
      <form
        className="relative mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <Textarea
          aria-label={title}
          rows={compact ? 3 : 2}
          resize="none"
          autoFocus={autoFocus}
          className="pr-14"
          placeholder={placeholder}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        <Button type="submit" rounded="pill" className="absolute bottom-3 right-3 h-9 w-9 !p-0" aria-label="Ask Nexa" title="Ask Nexa" loading={busy} disabled={!text.trim()}>
          <ArrowUp className="h-4 w-4" />
        </Button>
      </form>
      {ideas.length ? (
        <div className={compact ? 'mt-3 space-y-1.5' : 'mt-3 flex flex-wrap gap-2'}>
          {ideas.map((idea) => (
            <button
              key={idea}
              type="button"
              disabled={busy}
              onClick={() => send(idea)}
              className={`text-left text-xs text-ink-2 transition-colors hover:bg-accent-soft hover:text-accent disabled:opacity-50 ${compact ? 'block w-full rounded-ctl bg-canvas px-3 py-2' : 'rounded-pill bg-canvas px-3 py-1.5'}`}
            >
              {idea}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
