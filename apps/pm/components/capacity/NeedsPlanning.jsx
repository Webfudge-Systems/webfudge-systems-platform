'use client'

import { Button, Card } from '@webfudge/ui'
import { TaskChip } from './PlannerGrid'

const QUICK = [1, 2, 4, 8]

function Section({ title, hint, count, children }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-ink">
        {title} <span className="font-normal tabular-nums text-ink-2">{count}</span>
      </h3>
      <p className="mb-2 text-xs text-ink-2">{hint}</p>
      <ul className="space-y-2">{children}</ul>
    </section>
  )
}

/** Work the plan cannot count yet: open tasks with no due date, and planned tasks with no estimate. */
export default function NeedsPlanning({ undated, unestimated, manager, drag, setDrag, onOpenTask, onEstimate }) {
  return (
    <Card className="rounded-card shadow-card xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto">
      <h2 className="mb-4 text-base font-semibold text-ink">Needs planning</h2>
      <div className="space-y-6">
        {undated.length ? (
          <Section
            title="No due date"
            count={undated.length}
            hint={manager ? 'Drag onto a week to plan it.' : 'Not counted in any week yet.'}
          >
            {undated.map(({ task, row }) => (
              <li key={task.id} className="rounded-ctl ring-1 ring-line">
                <TaskChip
                  task={task}
                  meta={[row.name, task.project?.name].filter(Boolean).join(' · ')}
                  draggable={manager}
                  dragging={drag?.task.id === task.id}
                  onOpen={() => onOpenTask({ task, userId: row.userId, weekStart: null })}
                  onDragStart={() => setDrag({ task, userId: row.userId, weekStart: null })}
                  onDragEnd={() => setDrag(null)}
                />
              </li>
            ))}
          </Section>
        ) : null}
        {unestimated.length ? (
          <Section title="No estimate" count={unestimated.length} hint="Counts as 0 hours until you set one.">
            {unestimated.map(({ task, row, weekStart }) => (
              <li key={task.id} className="rounded-ctl px-2.5 py-2 ring-1 ring-line">
                <button
                  type="button"
                  className="block w-full truncate text-left text-[13px] font-medium text-ink hover:text-accent"
                  title={task.name}
                  onClick={() => onOpenTask({ task, userId: row.userId, weekStart })}
                >
                  {task.name}
                </button>
                <p className="truncate text-xs text-ink-2">{[row.name, task.project?.name].filter(Boolean).join(' · ')}</p>
                <div className="mt-2 flex gap-1.5">
                  {QUICK.map((h) => (
                    <Button
                      key={h}
                      size="sm"
                      variant="muted"
                      rounded="pill"
                      className="!h-7 flex-1 !px-0 text-xs"
                      onClick={() => onEstimate(task, h)}
                      aria-label={`Estimate ${task.name} at ${h} hours`}
                    >
                      {h}h
                    </Button>
                  ))}
                </div>
              </li>
            ))}
          </Section>
        ) : null}
      </div>
    </Card>
  )
}
