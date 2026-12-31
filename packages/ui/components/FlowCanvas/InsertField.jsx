'use client'

import { useRef, useState } from 'react'
import { Braces } from 'lucide-react'
import { Input } from '../Input'
import { Textarea } from '../Textarea'

/**
 * Text field that can take values from the record the flow is about ({{lead.companyName}}).
 * variables: [{ value: 'lead.companyName', label: 'Company', group: 'Lead' }]; a click drops one in at the cursor.
 */
export function InsertField({ value = '', onChange, variables = [], multiline = false, rows = 4, ...props }) {
  const wrap = useRef(null)
  const [open, setOpen] = useState(false)
  const text = String(value ?? '')

  const insert = (path) => {
    const el = wrap.current?.querySelector('input, textarea')
    const [a, b] = el ? [el.selectionStart ?? text.length, el.selectionEnd ?? text.length] : [text.length, text.length]
    const chip = `{{${path}}}`
    onChange(text.slice(0, a) + chip + text.slice(b))
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(a + chip.length, a + chip.length)
    })
  }
  const groups = [...new Set(variables.map((v) => v.group))]
  const Field = multiline ? Textarea : Input

  return (
    <div ref={wrap}>
      <Field value={text} onChange={(e) => onChange(e.target.value)} {...(multiline ? { rows } : {})} {...props} />
      {variables.length ? (
        <div className="mt-1.5">
          <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex items-center gap-1 rounded text-xs text-ink-2 hover:text-ink">
            <Braces className="h-3 w-3" aria-hidden /> {open ? 'Hide details' : 'Insert a detail'}
          </button>
          {open ? (
            <div className="fudge-fade mt-2 space-y-2 rounded-ctl bg-canvas p-2.5">
              {groups.map((g) => (
                <div key={g} className="flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-xs text-ink-2">{g}</span>
                  {variables.filter((v) => v.group === g).map((v) => (
                    <button key={v.value} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(v.value)} className="rounded-pill bg-white px-2 py-0.5 text-xs text-ink ring-1 ring-line hover:bg-accent-soft hover:text-accent">
                      {v.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
