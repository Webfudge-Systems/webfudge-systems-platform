'use client'

import { LayoutTemplate, FilePlus2 } from 'lucide-react'
import { Card, Select } from '@webfudge/ui'

/**
 * "Start from" picker on New Project (ticket W4): blank project or a built-in template.
 * When a template is picked, shows its phases and a person picker per role.
 */
export default function ProjectTemplatePicker({
  templates,
  value,
  onChange,
  roleAssignments,
  onRoleChange,
  userOptions,
  disabled = false,
}) {
  const selected = templates.find((t) => t.key === value) || null
  const chip = (active) =>
 `flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
      active ? 'border-accent bg-accent-soft ring-2 ring-accent/20' : 'border-line bg-white hover:border-accent-soft'
    }`

  return (
    <Card
      title={
        <span className="inline-flex items-center gap-3">
          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-accent">
            <LayoutTemplate className="h-4 w-4 text-white" />
          </span>
          <span>Start from</span>
        </span>
      }
      subtitle="Begin blank, or generate all phases and tasks from a template"
      variant="default"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5" role="radiogroup" aria-label="Start from">
        <button type="button" role="radio" aria-checked={!value} disabled={disabled} onClick={() => onChange('')} className={chip(!value)}>
          <FilePlus2 className="mt-0.5 h-5 w-5 shrink-0 text-ink-2" aria-hidden />
          <span>
            <span className="block text-sm font-semibold text-ink">Blank project</span>
            <span className="block text-xs text-ink-2">Add tasks yourself</span>
          </span>
        </button>
        {templates.map((t) => (
          <button
            key={t.key}
            type="button"
            role="radio"
            aria-checked={value === t.key}
            disabled={disabled}
            onClick={() => onChange(t.key)}
            className={chip(value === t.key)}
          >
            <LayoutTemplate className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden />
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-ink">{t.name}</span>
              <span className="block text-xs text-ink-2">
                {t.taskCount} tasks · ~{t.durationDays} days
              </span>
            </span>
          </button>
        ))}
      </div>

      {selected ? (
        <div className="mt-5 space-y-4 border-t border-line pt-4">
          <p className="text-sm text-ink-2">{selected.description}</p>
          <ol className="flex flex-wrap gap-2 text-xs">
            {selected.phases.map((p, i) => (
              <li key={p.name} className="rounded-full border border-line bg-canvas px-3 py-1 font-medium text-ink-2">
                {i + 1}. {p.name} <span className="text-ink-3">({p.taskCount})</span>
              </li>
            ))}
          </ol>
          <div>
            <p className="mb-2 text-sm font-medium text-ink-2">Who does what</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {selected.roles.map((r) => (
                <Select
                  key={r.key}
                  label={r.label}
                  value={roleAssignments[r.key] || ''}
                  onChange={(v) => onRoleChange(r.key, v)}
                  options={userOptions}
                  placeholder={r.key === 'projectManager' ? 'Project manager below' : 'Unassigned'}
                  disabled={disabled}
                />
              ))}
            </div>
            <p className="mt-2 text-xs text-ink-2">
              Task dates are counted from the project start date. Unassigned roles can be filled in later on each task.
            </p>
          </div>
        </div>
      ) : null}
    </Card>
  )
}
