'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, MoreHorizontal } from 'lucide-react'
import { clsx } from 'clsx'
import { Button } from '../Button'
import { Input } from '../Input'
import { TableRowActionMenuPortal } from '../TableRowActionMenuPortal'
import { billingMoney } from './billing'

/** One part of a white card: small heading, optional action on the right. */
export function BillingSection({ title, action, children, className }) {
  return (
    <section className={clsx('space-y-3', className)}>
      {title ? (
        <div className="flex min-h-8 items-center justify-between gap-3">
          <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  )
}

/** A part that stays closed until wanted. `hint` says what is inside while it is closed. */
export function Disclosure({ title, hint, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  return (
    <section>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="group flex w-full items-center justify-between gap-3 rounded-ctl py-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
        <span className="text-[15px] font-semibold text-ink">{title}</span>
        <span className="flex min-w-0 items-center gap-2 text-xs text-ink-2">
          {open ? null : <span className="truncate">{hint}</span>}
          <ChevronDown className={clsx('h-4 w-4 shrink-0 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
        </span>
      </button>
      {open ? <div id={id} className="fudge-fade space-y-4 pt-3">{children}</div> : null}
    </section>
  )
}

/** Label over value; empty ones are left out by the caller, not shown as a dash. */
export function Fact({ label, value, tone }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-ink-2">{label}</p>
      <p className={clsx('mt-1 truncate text-[15px] font-semibold tabular-nums', tone === 'bad' ? 'text-rose-ink' : tone === 'good' ? 'text-sage-ink' : 'text-ink')} title={typeof value === 'string' ? value : undefined}>{value}</p>
    </div>
  )
}

/** The "…" button. Items: { label, icon, onClick, danger }. */
/** A menu behind a button. Without `trigger` the button is a round "…"; items are { label, hint, icon, onClick, danger }. */
export function MoreMenu({ items, label = 'More actions', trigger, loading, disabled }) {
  const [anchor, setAnchor] = useState(null)
  const shown = items.filter(Boolean)
  if (!shown.length) return null
  return (
    <>
      <Button
        variant="secondary"
        rounded="pill"
        className={trigger ? '' : '!w-10 !px-0'}
        aria-label={label}
        loading={loading}
        disabled={disabled}
        aria-haspopup="menu"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          const triggerEl = e.currentTarget
          setAnchor((a) => (a ? null : { top: r.bottom + 6, left: r.right - 208, triggerEl }))
        }}
      >
        {trigger || <MoreHorizontal className="h-4 w-4" aria-hidden />}
      </Button>
      <TableRowActionMenuPortal open={Boolean(anchor)} anchor={anchor} onClose={() => setAnchor(null)} menuClassName="w-52" menuWidthPx={208}>
        {shown.map(({ label: text, hint, icon: Icon, onClick, danger }) => (
          <button
            key={text}
            type="button"
            role="menuitem"
            className={clsx('flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] font-medium', danger ? 'text-rose-ink hover:bg-rose-soft' : 'text-ink hover:bg-canvas')}
            onClick={() => { setAnchor(null); onClick() }}
          >
            {Icon ? <Icon className="h-4 w-4 shrink-0" aria-hidden /> : null}
            {hint ? <span>{text}<span className="block text-xs font-normal text-ink-2">{hint}</span></span> : text}
          </button>
        ))}
      </TableRowActionMenuPortal>
    </>
  )
}

/** What is being sold: type anything, or pick a saved product from the list that opens under it. */
export function ItemInput({ value, products, currency, onChange, onPick, ...props }) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(-1)
  const box = useRef(null)
  const q = value.trim().toLowerCase()
  const exact = products.some((p) => p.name.toLowerCase() === q)
  const found = (q && !exact ? products.filter((p) => `${p.name} ${p.sku || ''}`.toLowerCase().includes(q)) : products).slice(0, 8)
  const show = open && found.length > 0
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  const pick = (p) => { onPick(p); setOpen(false); setAt(-1) }
  return (
    <div ref={box} className="relative min-w-0 flex-1">
      <Input
        value={value}
        placeholder="Item or service"
        aria-label="Item or service"
        autoComplete="off"
        role="combobox"
        aria-expanded={show}
        onFocus={() => setOpen(true)}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setAt(-1) }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || e.key === 'Tab') setOpen(false)
          else if (show && e.key === 'ArrowDown') { e.preventDefault(); setAt((n) => Math.min(found.length - 1, n + 1)) }
          else if (show && e.key === 'ArrowUp') { e.preventDefault(); setAt((n) => Math.max(0, n - 1)) }
          else if (e.key === 'Enter') { e.preventDefault(); if (show && at >= 0) pick(found[at]) }
        }}
        {...props}
      />
      {show ? (
        <ul role="listbox" className="fudge-pop absolute left-0 right-0 top-full z-30 mt-1 max-h-64 origin-top overflow-y-auto rounded-2xl border border-line bg-white p-1.5 shadow-lg">
          {found.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === at}>
              <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)} onMouseEnter={() => setAt(i)} className={clsx('flex w-full items-center justify-between gap-3 rounded-ctl px-3 py-2 text-left text-[13px]', i === at ? 'bg-canvas' : '')}>
                <span className="min-w-0 truncate font-medium text-ink">{p.name}</span>
                <span className="shrink-0 tabular-nums text-ink-2">{p.bundleItems?.length ? 'Bundle' : billingMoney(p.unitPrice, currency, 0)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
