'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Avatar, Button, Modal } from '@webfudge/ui';
import { ownerDisplayFromUser } from '@webfudge/ui';
import { Search, UserCog } from 'lucide-react';
import { clsx } from 'clsx';

function memberHaystack(u) {
  return [u.name, u.email, u.firstName, u.lastName, u.username]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function matchesQuery(u, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return memberHaystack(u).includes(q);
}

/**
 * Change project owner (project manager) — centered modal with search.
 */
export default function ProjectOwnerPicker({
  users = [],
  ownerId = null,
  onChange,
  disabled = false,
  saving = false,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selectedId = ownerId != null && String(ownerId).trim() !== '' ? Number(ownerId) : null;

  const filteredUsers = useMemo(
    () => users.filter((u) => matchesQuery(u, query)),
    [users, query]
  );

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const pick = (id) => {
    onChange?.(id != null && id !== '' ? Number(id) : null);
    setOpen(false);
  };

  const modal =
    typeof document !== 'undefined' && open
      ? createPortal(
          <Modal
            isOpen={open}
            onClose={() => setOpen(false)}
            title="Change project owner"
            size="lg"
            contentClassName="space-y-4 !pt-4"
          >
            <p className="text-sm text-ink-2">
              Choose who manages this project. Only one owner at a time.
            </p>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3"
                aria-hidden
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name or email…"
                className="block w-full rounded-lg border border-line py-2.5 pl-9 pr-3 text-sm text-ink placeholder:text-ink-3 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-accent"
                autoComplete="off"
              />
            </div>
            <div className="grid max-h-[min(26rem,55vh)] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
              <button
                type="button"
                onClick={() => pick(null)}
                className={clsx(
 'flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition',
                  selectedId == null
                    ? 'border-accent-soft bg-accent-soft/80 ring-1 ring-accent-soft'
                    : 'border-line bg-white hover:border-line hover:bg-canvas'
                )}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-canvas-2 text-sm font-bold text-ink-2">
                  —
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">Unassigned</p>
                  <p className="text-xs text-ink-2">No project owner</p>
                </div>
              </button>
              {filteredUsers.length === 0 && users.length > 0 ? (
                <p className="col-span-full py-4 text-center text-sm text-ink-2 sm:col-span-2">
                  No members match your search.
                </p>
              ) : null}
              {users.length === 0 ? (
                <p className="col-span-full py-4 text-center text-sm text-ink-2 sm:col-span-2">
                  No organization members available.
                </p>
              ) : null}
              {filteredUsers.map((u) => {
                const derived = ownerDisplayFromUser(u);
                const secondary = u.email && u.email !== derived.label ? u.email : null;
                const selected = Number(u.id) === selectedId;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => pick(u.id)}
                    className={clsx(
 'flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition',
                      selected
                        ? 'border-accent-soft bg-accent-soft/80 ring-1 ring-accent-soft'
                        : 'border-line bg-white hover:border-line hover:bg-canvas'
                    )}
                  >
                    <Avatar
                      src={u.avatar || undefined}
                      alt={derived.label}
                      fallback={derived.avatarFallback}
                      size="md"
                      className="shrink-0 bg-gray-600 text-white"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{derived.label}</p>
                      {secondary ? <p className="truncate text-xs text-ink-2">{secondary}</p> : null}
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end border-t border-line pt-4">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </Modal>,
          document.body
        )
      : null;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || saving}
        onClick={() => setOpen(true)}
        className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap sm:w-auto"
      >
        <UserCog className="h-4 w-4 shrink-0 text-ink-2" strokeWidth={1.75} aria-hidden />
        {saving ? 'Saving…' : 'Change owner'}
      </Button>
      {modal}
    </>
  );
}
