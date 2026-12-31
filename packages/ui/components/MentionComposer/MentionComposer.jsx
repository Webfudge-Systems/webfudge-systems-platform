'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '../Avatar';
import {
  filterMentionUsers,
  formatMentionToken,
  getMentionContext,
  mentionUserLabel,
} from '../../utils/chatMentions';

/**
 * Textarea composer with @mention autocomplete.
 *
 * `plainMentions` shows a picked person as `@Full Name` while typing, instead of the raw token.
 * The caller then turns the text into tokens with `encodeMentions` before sending.
 */
export function MentionComposer({
  value,
  onChange,
  onKeyDown,
  mentionUsers = [],
  placeholder = 'Write a message…',
  disabled = false,
  textareaRef: externalTextareaRef,
  className = '',
  textareaClassName = '',
  minHeightPx = 22,
  maxHeightPx = 120,
  plainMentions = false,
}) {
  const internalRef = useRef(null);
  const textareaRef = externalTextareaRef || internalRef;
  const listRef = useRef(null);

  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionStart, setMentionStart] = useState(-1);
  const [mentionQuery, setMentionQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);

  const options = useMemo(
    () => filterMentionUsers(mentionUsers, mentionQuery),
    [mentionUsers, mentionQuery],
  );

  const syncMentionState = useCallback(
    (text, caret) => {
      const ctx = getMentionContext(text, caret);
      const picked = plainMentions && ctx && mentionUsers.some((u) => ctx.query.startsWith(`${mentionUserLabel(u)} `));
      if (!ctx || picked || mentionUsers.length === 0) {
        setMentionOpen(false);
        setMentionStart(-1);
        setMentionQuery('');
        return;
      }
      setMentionOpen(true);
      setMentionStart(ctx.start);
      setMentionQuery(ctx.query);
      setHighlightIndex(0);
    },
    [mentionUsers, plainMentions],
  );

  // Sending clears the text; shrink the box back with it.
  useLayoutEffect(() => {
    if (!value && textareaRef.current) textareaRef.current.style.height = 'auto';
  }, [value, textareaRef]);

  useEffect(() => {
    if (!mentionOpen) return;
    const el = listRef.current?.querySelector('[data-mention-active="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [mentionOpen, highlightIndex]);

  const closeMention = useCallback(() => {
    setMentionOpen(false);
    setMentionStart(-1);
    setMentionQuery('');
  }, []);

  const insertMention = useCallback(
    (user) => {
      const el = textareaRef.current;
      if (!el || mentionStart < 0) return;
      const caret = el.selectionStart ?? value.length;
      const token = plainMentions ? `@${mentionUserLabel(user)}` : formatMentionToken(user);
      const next = `${value.slice(0, mentionStart)}${token} ${value.slice(caret)}`;
      onChange(next);
      closeMention();
      requestAnimationFrame(() => {
        const pos = mentionStart + token.length + 1;
        el.focus();
        el.setSelectionRange(pos, pos);
      });
    },
    [closeMention, mentionStart, onChange, plainMentions, textareaRef, value],
  );

  const handleChange = (e) => {
    const next = e.target.value;
    onChange(next);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, maxHeightPx)}px`;
    syncMentionState(next, e.target.selectionStart ?? next.length);
  };

  const handleSelect = (e) => {
    syncMentionState(e.target.value, e.target.selectionStart ?? e.target.value.length);
  };

  const handleKeyDown = (e) => {
    if (mentionOpen && options.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightIndex((i) => (i + 1) % options.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightIndex((i) => (i - 1 + options.length) % options.length);
        return;
      }
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        insertMention(options[highlightIndex]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMention();
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        insertMention(options[highlightIndex]);
        return;
      }
    }
    onKeyDown?.(e);
  };

  // Once a space is typed and nobody matches, it was not a mention.
  const showDropdown = mentionOpen && mentionUsers.length > 0 && (options.length > 0 || !/\s/.test(mentionQuery));

  return (
    <div className={`relative flex-1 min-w-0 ${className}`}>
      {showDropdown ? (
        <div
          ref={listRef}
          className="absolute bottom-full left-0 right-0 z-20 mb-2 max-h-48 overflow-y-auto rounded-ctl border border-line bg-white p-1 shadow-[0_16px_48px_rgba(21,20,15,0.14)]"
          role="listbox"
        >
          {options.length === 0 ? (
            <p className="px-3 py-2 text-xs text-ink-2">No matching people</p>
          ) : (
            options.map((user, index) => {
              const label = mentionUserLabel(user);
              const active = index === highlightIndex;
              return (
                <button
                  key={user.id ?? label}
                  type="button"
                  role="option"
                  aria-selected={active}
                  data-mention-active={active ? 'true' : 'false'}
                  className={`flex w-full items-center gap-2.5 rounded-ctl px-2.5 py-1.5 text-left text-sm text-ink transition-colors ${
                    active ? 'bg-canvas' : 'hover:bg-canvas/60'
                  }`}
                  onMouseDown={(ev) => {
                    ev.preventDefault();
                    insertMention(user);
                  }}
                >
                  <Avatar size="sm" fallback={label.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()} />
                  <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
                  {user.email ? (
                    <span className="hidden truncate text-xs text-ink-3 sm:block max-w-[140px]">
                      {user.email}
                    </span>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      ) : null}

      <textarea
        ref={textareaRef}
        value={value}
        onChange={handleChange}
        onSelect={handleSelect}
        onClick={handleSelect}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          setTimeout(closeMention, 120);
        }}
        rows={1}
        disabled={disabled}
        placeholder={placeholder}
        className={textareaClassName}
        style={{ minHeight: `${minHeightPx}px`, maxHeight: `${maxHeightPx}px`, overflowY: 'auto' }}
      />
    </div>
  );
}
