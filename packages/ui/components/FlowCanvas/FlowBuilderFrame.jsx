'use client'

import { clsx } from 'clsx'
import { X } from 'lucide-react'
import { Button } from '../Button'
import { FlowStepList } from './FlowStepList'
import { StepTile } from './StepTile'

/**
 * The body of a flow builder: steps on the left, canvas in the middle, a panel on the right only when there is
 * something to set. Pass a FlowCanvas as children and a FlowPanel (or nothing) as `panel`.
 */
export function FlowBuilderFrame({ groups = [], onPick, palette = true, panel, children, className }) {
  return (
    <div data-fills-page className={clsx('relative flex min-h-[28rem] flex-1 overflow-hidden rounded-card bg-white shadow-card', className)}>
      {palette ? (
        <aside aria-label="Steps" className="hidden w-[264px] shrink-0 border-r border-line lg:block">
          <FlowStepList groups={groups} onPick={onPick} draggable className="h-full" />
        </aside>
      ) : null}
      <div className="min-w-0 flex-1">{children}</div>
      {panel}
    </div>
  )
}

/** Right-hand panel: what it is about at the top, scrolling settings, actions pinned at the bottom. */
export function FlowPanel({ icon, tint, title, subtitle, onClose, footer, children, className }) {
  return (
    <aside aria-label={title} className="fudge-panel absolute inset-y-0 right-0 z-30 flex w-full max-w-[344px] flex-col border-l border-line bg-white xl:static xl:w-[344px] xl:shrink-0">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        {icon ? <StepTile icon={icon} tint={tint} /> : null}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-ink">{title}</h2>
          {subtitle ? <p className="truncate text-xs text-ink-2" title={typeof subtitle === 'string' ? subtitle : undefined}>{subtitle}</p> : null}
        </div>
        {onClose ? (
          <Button variant="ghost" size="sm" className="h-8 w-8 shrink-0 !p-0" aria-label="Close panel" title="Close" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        ) : null}
      </header>
      <div className={clsx('min-h-0 flex-1 overflow-y-auto p-4 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-canvas-2', className)}>{children}</div>
      {footer ? <footer className="border-t border-line p-3">{footer}</footer> : null}
    </aside>
  )
}

/** One setting in a FlowPanel: small label, the control, a line of help. */
export function FlowField({ label, help, children }) {
  return (
    <div>
      {label ? <p className="mb-1.5 text-xs font-medium text-ink-2">{label}</p> : null}
      {children}
      {help ? <p className="mt-1.5 text-xs leading-relaxed text-ink-2">{help}</p> : null}
    </div>
  )
}
