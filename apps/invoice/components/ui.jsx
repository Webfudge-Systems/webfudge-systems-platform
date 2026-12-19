'use client'

import { X } from 'lucide-react'
import { STATUS_STYLE, STATUS_LABEL } from '../lib/format'

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="no-print mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="mb-1 text-xs text-ink-3" suppressHydrationWarning>
          {new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-ink dark:text-neutral-100">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-2 dark:text-ink-3">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-2">{actions}</div>
    </div>
  )
}

export function Page({ children }) {
  return <div className="mx-auto w-full max-w-6xl px-6 py-8">{children}</div>
}

export function Card({ children, className = '' }) {
  return <div className={`rounded-2xl border border-line bg-white p-5 shadow-card dark:border-neutral-800 dark:bg-neutral-900 ${className}`}>{children}</div>
}

export function Kpi({ label, value, hint, tone = '' }) {
  return (
    <Card>
      <p className="text-xs font-medium uppercase tracking-wide text-ink-3">{label}</p>
      <p className={`mt-2 text-2xl font-semibold tracking-tight ${tone || 'text-ink dark:text-neutral-100'}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
    </Card>
  )
}

export function StatusPill({ status }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[status] || STATUS_STYLE.DRAFT}`}>{STATUS_LABEL[status] || status}</span>
}

const BTN = {
  primary: 'bg-accent text-white hover:opacity-90',
  secondary: 'border border-line bg-white text-ink hover:bg-canvas dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800',
  danger: 'border border-red-200 bg-white text-red-600 hover:bg-red-50 dark:border-red-900 dark:bg-neutral-900',
}
export function Button({ variant = 'primary', className = '', ...props }) {
  return <button type="button" {...props} className={`inline-flex min-h-[38px] items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${BTN[variant]} ${className}`} />
}

export function Field({ label, children, hint }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-ink-2 dark:text-neutral-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-3">{hint}</span>}
    </label>
  )
}

export const inputCls = 'w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-accent dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100'

export function Modal({ open, onClose, title, children, footer }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl dark:bg-neutral-900" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-canvas-2"><X className="h-4 w-4" /></button>
        </div>
        {children}
        {footer && <div className="mt-5 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  )
}

export function Empty({ title, hint, action }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-14 text-center dark:border-neutral-800">
      <p className="font-medium text-ink dark:text-neutral-100">{title}</p>
      {hint && <p className="mx-auto mt-1 max-w-sm text-sm text-ink-3">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorNote({ error }) {
  if (!error) return null
  return <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">{error.message || String(error)}</p>
}

export function Table({ columns, rows, onRowClick, empty }) {
  if (!rows?.length) return empty || null
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-white dark:border-neutral-800 dark:bg-neutral-900">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-xs uppercase tracking-wide text-ink-3 dark:border-neutral-800">
          <tr>{columns.map((c) => <th key={c.key} className={`px-4 py-3 font-medium ${c.align === 'right' ? 'text-right' : ''}`}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} onClick={onRowClick ? () => onRowClick(r) : undefined} className={`border-b border-line last:border-0 dark:border-neutral-800 ${onRowClick ? 'cursor-pointer hover:bg-canvas dark:hover:bg-neutral-800/60' : ''}`}>
              {columns.map((c) => <td key={c.key} className={`px-4 py-3 ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>{c.render ? c.render(r) : r[c.key] ?? '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
