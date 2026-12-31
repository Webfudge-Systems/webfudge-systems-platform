'use client'

import { useEffect, useState } from 'react'
import { getAppUrl } from '@webfudge/utils'
import { Card } from '../Card'
import { Button } from '../Button'
import { Badge } from '../Badge'

/**
 * Fudge Nexa confirm card (assistant step 2). Shows what the assistant WANTS to do. Nothing happens
 * until the person clicks Confirm; the card only ever acts on a click, never on mount.
 *
 * proposal: { proposalId, expiresAt, preview: { title, summary, fields: [{label,value}], warnings,
 *           verb?: 'create' | 'update' | 'add' | 'send' | 'start', undoable?: false when it cannot be taken back } }
 * service:  { confirm(id), cancel(id), undo(id) }  each resolves the updated action
 *           ({ status, result, executedAt }) or rejects with an Error that has .message / .status
 * undoWindowMs: how long Undo stays offered after confirming (backend default 24 h)
 */
/** verb -> [button, while it runs, done, did not work] */
const WORDS = {
  create: ['Confirm', 'Creating', 'Created', 'Not created'],
  update: ['Confirm', 'Updating', 'Updated', 'Not updated'],
  add: ['Add', 'Adding', 'Added', 'Not added'],
  send: ['Send', 'Sending', 'Sent', 'Not sent'],
  start: ['Start', 'Starting', 'Started', 'Not started'],
}
const LIVE_STATE = { executed: 'done', rejected: 'cancelled', undone: 'undone', failed: 'failed', executing: 'confirming' }
const initialState = (p) => (p?.status === 'already_confirmed' ? 'done' : LIVE_STATE[p?.live?.status] || 'ready')
/** Where a proposal stands before anyone clicks: 'ready' means it is waiting for the person. */
export const proposalState = (p) => (initialState(p) === 'ready' && p?.expiresAt && Date.parse(p.expiresAt) < Date.now() ? 'expired' : initialState(p))
const recordHref = (r) => (r?.url ? (r.app ? `${getAppUrl(r.app)}${r.url}` : r.url) : null)

export function ConfirmCard({ proposal, service, undoWindowMs = 24 * 60 * 60 * 1000, onStateChange, className }) {
  const [state, setState] = useState(initialState(proposal))
  const [result, setResult] = useState(proposal?.live?.result || proposal?.result || null)
  const [executedAt, setExecutedAt] = useState(proposal?.live?.executedAt ? Date.parse(proposal.live.executedAt) : null)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (state !== 'ready') return undefined
    const id = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(id)
  }, [state])

  const preview = proposal?.preview || {}
  const [goWord, busyWord, doneWord, failedWord] = WORDS[preview.verb] || WORDS.create
  const expired = state === 'ready' && proposal?.expiresAt && Date.parse(proposal.expiresAt) < now
  const effective = expired ? 'expired' : state
  const canUndo = effective === 'done' && preview.undoable !== false && (!executedAt || Date.now() - executedAt < undoWindowMs)

  useEffect(() => {
    if (expired) onStateChange?.('expired')
  }, [expired]) // eslint-disable-line react-hooks/exhaustive-deps

  const move = (next) => {
    setState(next)
    if (onStateChange) onStateChange(next)
  }

  async function run(action, next) {
    setError('')
    move(action === 'confirm' ? 'confirming' : action === 'cancel' ? 'cancelling' : 'undoing')
    try {
      const out = await service[action](proposal.proposalId)
      if (action === 'confirm') {
        setResult(out?.result || null)
        setExecutedAt(out?.executedAt ? Date.parse(out.executedAt) : Date.now())
      }
      move(next)
      // Lists that are open behind the panel can listen for this and load again.
      if (action !== 'cancel') window.dispatchEvent(new CustomEvent('fudge:nexa-change', { detail: { tool: proposal.tool } }))
    } catch (err) {
      setError(err?.message || 'Something went wrong. Nothing was changed.')
      // A failed confirm leaves the proposal pending (unless it expired or was already decided).
      move(err?.status === 410 ? 'expired' : err?.status === 409 ? (action === 'undo' ? 'done' : 'failed') : action === 'undo' ? 'done' : 'ready')
    }
  }

  const busy = state === 'confirming' || state === 'cancelling' || state === 'undoing'
  const badge = {
    ready: ['Waiting for you', 'pending'],
    confirming: [busyWord, 'pending'],
    cancelling: ['Cancelling', 'pending'],
    undoing: ['Undoing', 'pending'],
    done: [doneWord, 'success'],
    cancelled: ['Cancelled', 'default'],
    expired: ['Expired', 'default'],
    failed: [failedWord, 'danger'],
    undone: ['Undone', 'default'],
  }[effective] || ['', 'default']

  return (
    <Card variant="outlined" className={className} padding>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{preview.title || 'Suggested change'}</p>
          <p className="mt-0.5 text-sm text-ink-2">{preview.summary}</p>
        </div>
        <Badge variant={badge[1]} size="sm">{badge[0]}</Badge>
      </div>

      {Array.isArray(preview.fields) && preview.fields.length > 0 && (
        <dl className="mt-3 divide-y divide-line rounded-card bg-canvas px-3">
          {preview.fields.map((f, i) => (
            <div key={`${i}-${f.label}`} className="flex items-baseline justify-between gap-4 py-2 text-sm">
              <dt className="min-w-0 max-w-[55%] text-ink-2">{f.label}</dt>
              <dd className="min-w-0 whitespace-pre-line break-words text-right text-ink">{String(f.value)}</dd>
            </div>
          ))}
        </dl>
      )}

      {Array.isArray(preview.warnings) && preview.warnings.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-sand-ink">
          {preview.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      {error && <p role="alert" className="mt-3 text-sm text-rose-ink">{error}</p>}

      {(effective === 'ready' || state === 'confirming' || state === 'cancelling') && (
        <div className="mt-4 flex items-center justify-end gap-2">
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => run('cancel', 'cancelled')}>
            Cancel
          </Button>
          <Button loading={state === 'confirming'} size="sm" rounded="pill" disabled={busy} onClick={() => run('confirm', 'done')}>
            {goWord}
          </Button>
        </div>
      )}

      {(effective === 'done' || state === 'undoing') && (
        <div className="mt-4 flex items-center justify-between gap-2 text-sm">
          <span className="text-ink-2">
            {recordHref(result) ? (
              <a className="text-accent hover:underline" href={recordHref(result)}>
                {result.invoiceNumber || result.companyName || result.name || 'Open it'}
              </a>
            ) : (
              'Done.'
            )}
          </span>
          {canUndo && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => run('undo', 'undone')}>
              Undo
            </Button>
          )}
        </div>
      )}

      {effective === 'expired' && <p className="mt-3 text-sm text-ink-2">This suggestion timed out. Ask again for a fresh one.</p>}
    </Card>
  )
}

/** Wraps a strapiClient-like `{ post(url) }` for the three endpoints the card uses. */
export function createConfirmService(client) {
  const call = async (id, verb) => {
    const res = await client.post(`/ai/actions/${id}/${verb}`, {})
    return res?.data?.data ?? res?.data ?? res
  }
  return { confirm: (id) => call(id, 'approve'), cancel: (id) => call(id, 'reject'), undo: (id) => call(id, 'undo') }
}
