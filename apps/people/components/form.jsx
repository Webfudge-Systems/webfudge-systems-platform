'use client'

import { useState } from 'react'
import { Button, Checkbox, FileField, Input, SelectField, Textarea } from '@webfudge/ui'
import { uploadFile } from '../lib/api'
import { useAction, useLoad } from '../lib/useLoad'
import { peopleApi } from '../lib/api'
import { WEEKDAYS } from '../lib/constants'
import { Notice } from './shared'

/** Picks a colleague. `loginOnly` keeps people who can sign in; `exclude` hides one id. */
export function PersonSelect({ value, onChange, label, placeholder = 'Choose a person', exclude, loginOnly, required, disabled }) {
  const { data } = useLoad(() => peopleApi.employees.list(), [])
  const rows = (data || []).filter((e) => e.id !== exclude && (!loginOnly || e.hasLogin))
  return (
    <SelectField label={label} value={value ?? ''} required={required} disabled={disabled} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">{placeholder}</option>
      {rows.map((e) => <option key={e.id} value={e.id}>{e.designation ? `${e.name}, ${e.designation}` : e.name}</option>)}
    </SelectField>
  )
}

export function WeekdayPicker({ label, value = [], onChange }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-medium text-ink-2">{label}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {WEEKDAYS.map(([d, name]) => <Checkbox key={d} label={name} checked={value.includes(d)} onChange={(on) => onChange(on ? [...value, d] : value.filter((x) => x !== d))} />)}
      </div>
    </fieldset>
  )
}

const MAX_FILE = 10 * 1024 * 1024
const DOCS = 'image/jpeg,image/png,image/webp,application/pdf'

function FormField({ f, value, set, busy }) {
  const label = f.required && !['text', 'number', 'date', 'month', 'time', 'email', undefined].includes(f.type) ? `${f.label} *` : f.label
  if (f.type === 'select') {
    return (
      <SelectField label={label} value={value ?? ''} disabled={f.disabled} onChange={(e) => set(e.target.value === '' ? null : f.numeric ? Number(e.target.value) : e.target.value)}>
        {f.placeholder !== undefined ? <option value="">{f.placeholder}</option> : null}
        {(f.options || []).map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </SelectField>
    )
  }
  if (f.type === 'person') return <PersonSelect label={label} value={value} onChange={set} exclude={f.exclude} loginOnly={f.loginOnly} placeholder={f.placeholder} disabled={f.disabled} />
  if (f.type === 'textarea') return <Textarea label={label} rows={f.rows || 3} value={value ?? ''} placeholder={f.placeholder} onChange={(e) => set(e.target.value)} />
  if (f.type === 'checkbox') return <Checkbox label={f.label} description={f.hint} checked={Boolean(value)} onChange={set} />
  if (f.type === 'weekdays') return <WeekdayPicker label={label} value={value || []} onChange={set} />
  if (f.type === 'file') return <FileField label={label} accept={DOCS} maxBytes={MAX_FILE} value={value || null} onFile={set} onClear={() => set(null)} onReject={f.onReject} busy={busy} hint={f.hint || 'PDF, JPG, PNG or WebP up to 10 MB.'} />
  return <Input label={f.label} type={f.type || 'text'} required={f.required} disabled={f.disabled} value={value ?? ''} placeholder={f.placeholder} min={f.min} max={f.max} step={f.step} maxLength={f.maxLength} autoComplete="off" onChange={(e) => set(e.target.value)} />
}

/**
 * One form for every record in People, so labels, spacing, errors and buttons are the same everywhere.
 *   fields: [{ name, label, type, required, options, hint, wide, show(values) }]
 *   type: text (default) | number | date | month | time | email | select | person | textarea | checkbox | weekdays | file
 * A picked file is uploaded on submit and arrives as { id, url }. Empty text is sent as null, which clears it.
 */
export function Form({ fields, initial = {}, onSubmit, onDone, onCancel, submitLabel = 'Save', children, footer }) {
  const start = () => Object.fromEntries(fields.map((f) => [f.name, pick(f, initial)]))
  const [values, setValues] = useState(start)
  const [reject, setReject] = useState('')
  const { busy, error, run, setError } = useAction()
  const set = (name) => (v) => { setReject(''); setError(null); setValues((old) => ({ ...old, [name]: v })) }
  const shown = fields.filter((f) => !f.show || f.show(values))

  const submit = async (e) => {
    e.preventDefault()
    const missing = shown.find((f) => f.required && f.type !== 'checkbox' && (values[f.name] == null || values[f.name] === ''))
    if (missing) { setReject(`${missing.label} is required.`); return }
    await run('save', async () => {
      const out = {}
      for (const f of shown) {
        const v = values[f.name]
        if (f.type === 'file') { if (v) out[f.name] = await uploadFile(v) } else if (f.type === 'number') { if (v !== '' && v != null) out[f.name] = Number(v) } else out[f.name] = v === '' ? null : v
      }
      const saved = await onSubmit(out, values)
      onDone?.(saved)
    })
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-4 md:grid-cols-2">
        {shown.map((f) => (
          <div key={f.name} className={f.wide || ['textarea', 'file', 'weekdays', 'checkbox'].includes(f.type) ? 'md:col-span-2' : ''}>
            <FormField f={{ ...f, onReject: setReject }} value={values[f.name]} set={set(f.name)} busy={busy === 'save'} />
            {f.hint && !['checkbox', 'file'].includes(f.type) ? <p className="mt-1 text-xs text-ink-2">{f.hint}</p> : null}
          </div>
        ))}
      </div>
      {typeof children === 'function' ? children(values, setValues) : children}
      <Notice error={error || reject || null} />
      <div className="flex items-center justify-end gap-2 pt-1">
        {footer}
        {onCancel ? <Button type="button" variant="secondary" rounded="pill" onClick={onCancel}>Cancel</Button> : null}
        <Button loading={Boolean(busy)} type="submit" rounded="pill" disabled={Boolean(busy)}>{busy ? 'Saving…' : submitLabel}</Button>
      </div>
    </form>
  )
}

/** Starting value: the record's own value (the id of a linked record), otherwise the field's default. */
function pick(f, initial) {
  const v = initial[f.name]
  if (f.type === 'file') return null
  if (v && typeof v === 'object' && !Array.isArray(v)) return v.id ?? null
  if (v === undefined || v === null) return f.default ?? (f.type === 'checkbox' ? false : null)
  if (f.type === 'time') return String(v).slice(0, 5)
  return v
}
