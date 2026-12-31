'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, Circle, FolderKanban } from 'lucide-react'
import { Button, InlineNotice, Input, ListSkeleton, Modal, SegmentedControl, Textarea } from '@webfudge/ui'
import goalService from '../../lib/api/goalService'
import { GoalProgress, HEALTH, HealthBadge, krValueText, relativeTime } from './goalUi'
import useSave from '../useSave'

function LinkedWork({ kr }) {
  const chip = 'inline-flex max-w-full items-center gap-1.5 rounded-pill bg-canvas px-2.5 py-1 text-xs text-ink-2'
  if (!kr.tasks?.length && !kr.projects?.length) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {(kr.projects || []).map((p) => (
        <Link key={`p${p.id}`} href={`/projects/${p.slug || p.id}`} className={`${chip} hover:bg-canvas-2 hover:text-ink`}>
          <FolderKanban className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">{p.name}</span>
        </Link>
      ))}
      {(kr.tasks || []).map((t) => (
        <Link key={`t${t.id}`} href={`/tasks/${t.id}`} className={`${chip} hover:bg-canvas-2 hover:text-ink`}>
          {t.done ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-sage-ink" aria-label="Done" /> : <Circle className="h-3.5 w-3.5 shrink-0" aria-label="Open" />}
          <span className="truncate">{t.name}</span>
        </Link>
      ))}
      {kr.hiddenTaskCount ? <span className="self-center text-xs text-ink-2">and {kr.hiddenTaskCount} you can&apos;t see</span> : null}
    </div>
  )
}

/** Where a key result stands: update it (if you may), see its linked work and past updates. */
export default function CheckInModal({ kr, onClose, onSaved }) {
  const byTasks = kr.metricType === 'tasks'
  const [value, setValue] = useState(String(kr.currentValue ?? ''))
  const [confidence, setConfidence] = useState(kr.confidence || 'on_track')
  const [note, setNote] = useState('')
  const [history, setHistory] = useState(null)
  const { saving, error, save } = useSave(onSaved)

  useEffect(() => {
    goalService
      .listCheckIns(kr.id)
      .then((r) => setHistory(r?.data || []))
      .catch(() => setHistory(false))
  }, [kr.id])

  const valid = byTasks ? note.trim() || confidence !== kr.confidence : value.trim() !== '' && Number.isFinite(Number(value))
  const submit = (e) => {
    e.preventDefault()
    save(() => goalService.checkIn(kr.id, byTasks ? { confidence, note } : { value: Number(value), confidence, note }))
  }

  return (
    <Modal isOpen onClose={onClose} size="md" title={kr.title} description={[krValueText(kr), kr.owner?.name].filter(Boolean).join(' · ')}>
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <GoalProgress value={kr.progress} health={kr.confidence} size="md" className="flex-1" label={kr.title} />
          <span className="text-sm font-semibold tabular-nums text-ink">{Math.round(kr.progress)}%</span>
        </div>
        <LinkedWork kr={kr} />
        {kr.canCheckIn ? (
          <form onSubmit={submit} className="space-y-4">
            {byTasks ? null : (
              <Input
                label={`Where is it now?${kr.metricType === 'percent' ? ' (%)' : kr.unit ? ` (${kr.unit})` : ''}`}
                aria-label="Where is it now?"
                inputMode="decimal"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                autoFocus
              />
            )}
            <div>
              <p className="mb-1.5 text-xs font-medium text-ink-2">How does it look?</p>
              <SegmentedControl
                size="sm"
                aria-label="How does it look?"
                pillClassName="bg-ink"
                value={confidence}
                onChange={setConfidence}
                options={Object.entries(HEALTH).map(([v, h]) => ({ value: v, label: h.label }))}
              />
            </div>
            <Textarea
              label="Note (optional)"
              aria-label="Note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What moved, what's blocking"
              maxLength={2000}
            />
            {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
            <Modal.Footer>
              <Button type="button" variant="outline" rounded="pill" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" rounded="pill" loading={saving} disabled={!valid}>
                Save update
              </Button>
            </Modal.Footer>
          </form>
        ) : null}
        <div>
          <p className="mb-1 text-sm font-semibold text-ink">Past updates</p>
          {history === null ? <ListSkeleton rows={2} avatar={false} /> : null}
          {history === false ? <p className="text-sm text-ink-2">Could not load past updates.</p> : null}
          {history && !history.length ? <p className="text-sm text-ink-2">None yet.</p> : null}
          {history?.length ? (
            <ol className="divide-y divide-line">
              {history.map((c) => (
                <li key={c.id} className="py-2.5 text-sm">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {c.progress != null ? <span className="font-semibold tabular-nums text-ink">{Math.round(c.progress)}%</span> : null}
                    {c.confidence ? <HealthBadge value={c.confidence} /> : null}
                    <span className="ml-auto text-xs text-ink-2" title={new Date(c.createdAt).toLocaleString()}>
                      {[c.source === 'auto' ? 'Automatic' : c.author?.name, relativeTime(c.createdAt)].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  {c.note ? <p className="mt-1 text-ink-2">{c.note}</p> : null}
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </div>
    </Modal>
  )
}
