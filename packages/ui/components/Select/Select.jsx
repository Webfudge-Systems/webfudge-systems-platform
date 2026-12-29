'use client'

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react'

const SEARCHABLE_OPTION_THRESHOLD = 8
const DEFAULT_LIST_MAX_HEIGHT = 'max-h-52'
const MENU_GAP_PX = 4
const VIEWPORT_PADDING_PX = 8
const SEARCH_HEADER_HEIGHT_PX = 56
const MIN_LIST_HEIGHT_PX = 96
const PREFERRED_LIST_MAX_PX = 208 // matches max-h-52

/** Visible scrollbar for searchable dropdown lists (Windows overlay scrollbars, portaled menus). */
const SCROLLABLE_OPTIONS_LIST_CLASS =
 'min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:thin] [scrollbar-color:#CFCDC2_transparent] [&::-webkit-scrollbar]:w-2.5 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-canvas [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#CFCDC2] hover:[&::-webkit-scrollbar-thumb]:bg-ink-3'

function normalizeValue(value) {
  if (value == null) return ''
  return String(value)
}

function SearchableSelect({
  label,
  error,
  options = [],
  placeholder = 'Select an option',
  allowEmpty = true,
  required = false,
  className,
  containerClassName,
  icon: Icon,
  onChange,
  value,
  disabled,
  searchable = true,
  searchPlaceholder = 'Search…',
  listMaxHeight = DEFAULT_LIST_MAX_HEIGHT,
  listClassName,
  menuPortal = true,
  chevronClassName,
  /** When true, shows "Add …" when search text does not match an existing option. */
  allowCustom = false,
  /** Called when the user adds a new custom option (plus button or "Add …" row). */
  onCustomAdd,
  id: idProp,
  ...props
}) {
  const autoId = useId()
  const controlId = idProp || autoId
  const listboxId = `${controlId}-listbox`
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const searchRef = useRef(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [addMode, setAddMode] = useState(false)
  const [addInput, setAddInput] = useState('')
  const [activeIdx, setActiveIdx] = useState(-1)
  const listRef = useRef(null)
  const addInputRef = useRef(null)
  const [menuCoords, setMenuCoords] = useState({
    top: undefined,
    bottom: undefined,
    left: 0,
    width: 0,
    placement: 'below',
    maxHeight: undefined,
    listMaxHeight: undefined,
  })

  const normalizedValue = normalizeValue(value)

  const allOptions = useMemo(() => {
    const rows = options.map((option) => ({
      value: normalizeValue(option.value),
      label: option.label ?? option.value,
      disabled: Boolean(option.disabled),
      leading: option.leading ?? null,
    }))
    if (!allowEmpty) return rows
    const hasEmpty = rows.some((row) => row.value === '')
    if (hasEmpty) return rows
    return [{ value: '', label: placeholder, disabled: false }, ...rows]
  }, [allowEmpty, options, placeholder])

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allOptions
    return allOptions.filter((row) => String(row.label).toLowerCase().includes(q))
  }, [allOptions, query])

  const customAddLabel = useMemo(() => {
    const q = query.trim()
    if (!allowCustom || !q) return null
    const lower = q.toLowerCase()
    const exists = allOptions.some(
      (row) =>
        row.label.toLowerCase() === lower ||
        row.value.toLowerCase() === lower
    )
    return exists ? null : q
  }, [allowCustom, allOptions, query])

  const selectedOption = useMemo(
    () => allOptions.find((row) => row.value === normalizedValue),
    [allOptions, normalizedValue]
  )

  const displayLabel = selectedOption?.label || placeholder
  const showSearch = searchable || allowCustom

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return undefined

    const updatePosition = () => {
      const trigger = triggerRef.current
      if (!trigger) return

      const rect = trigger.getBoundingClientRect()
      const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_PADDING_PX
      const spaceAbove = rect.top - VIEWPORT_PADDING_PX
      const menuHeight = menuRef.current?.offsetHeight ?? 0
      const preferredHeight = Math.min(
        PREFERRED_LIST_MAX_PX + SEARCH_HEADER_HEIGHT_PX,
        menuHeight || PREFERRED_LIST_MAX_PX + SEARCH_HEADER_HEIGHT_PX
      )

      const openAbove =
        spaceBelow < preferredHeight + MENU_GAP_PX && spaceAbove > spaceBelow

      const availableSpace = (openAbove ? spaceAbove : spaceBelow) - MENU_GAP_PX
      const panelMaxHeight = Math.max(
        SEARCH_HEADER_HEIGHT_PX + MIN_LIST_HEIGHT_PX,
        availableSpace
      )
      const listMaxHeight = Math.max(
        MIN_LIST_HEIGHT_PX,
        Math.min(PREFERRED_LIST_MAX_PX, panelMaxHeight - SEARCH_HEADER_HEIGHT_PX)
      )

      setMenuCoords({
        placement: openAbove ? 'above' : 'below',
        top: menuPortal && !openAbove ? rect.bottom + MENU_GAP_PX : undefined,
        bottom: menuPortal && openAbove ? window.innerHeight - rect.top + MENU_GAP_PX : undefined,
        left: rect.left,
        width: rect.width,
        maxHeight: panelMaxHeight,
        listMaxHeight,
      })
    }

    let resizeObserver

    const connectObserver = () => {
      const menuEl = menuRef.current
      if (!menuEl || typeof ResizeObserver === 'undefined') return
      resizeObserver = new ResizeObserver(updatePosition)
      resizeObserver.observe(menuEl)
    }

    updatePosition()
    const raf = requestAnimationFrame(() => {
      updatePosition()
      connectObserver()
    })

    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
      resizeObserver?.disconnect()
    }
  }, [open, menuPortal, filteredOptions.length, query])

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      const target = event.target
      if (rootRef.current?.contains(target)) return
      if (menuRef.current?.contains(target)) return
      setOpen(false)
      resetMenuState()
    }
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false)
        resetMenuState()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const t = window.setTimeout(() => {
      if (addMode) addInputRef.current?.focus()
      else if (showSearch) searchRef.current?.focus()
      else listRef.current?.focus()
    }, 0)
    return () => window.clearTimeout(t)
  }, [open, addMode])

  const resetMenuState = () => {
    setActiveIdx(-1)
    setQuery('')
    setAddMode(false)
    setAddInput('')
  }

  const pick = (nextValue, { isCustom = false } = {}) => {
    if (onChange) onChange(nextValue)
    if (isCustom && onCustomAdd) onCustomAdd(nextValue)
    setOpen(false)
    resetMenuState()
  }

  const confirmCustomAdd = (rawValue) => {
    const v = (rawValue || '').trim()
    if (!v) return
    const lower = v.toLowerCase()
    const existing = allOptions.find(
      (row) =>
        row.label.toLowerCase() === lower ||
        row.value.toLowerCase() === lower
    )
    if (existing && !existing.disabled) {
      pick(existing.value)
      return
    }
    pick(v, { isCustom: true })
  }

  useEffect(() => {
    if (!open) return
    const i = filteredOptions.findIndex((r) => r.value === normalizedValue)
    setActiveIdx(i)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const onMenuKeyDown = (event) => {
    if (addMode) return
    const enabled = filteredOptions.map((r, i) => (r.disabled ? -1 : i)).filter((i) => i >= 0)
    if (!enabled.length) return
    const pos = enabled.indexOf(activeIdx)
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIdx(enabled[Math.min(enabled.length - 1, pos + 1)])
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIdx(enabled[Math.max(0, pos - 1)])
    } else if (event.key === 'Enter' && activeIdx >= 0) {
      event.preventDefault()
      pick(filteredOptions[activeIdx].value)
    } else if (event.key === 'Tab') {
      setOpen(false)
      resetMenuState()
    }
  }

  useEffect(() => {
    if (!open || activeIdx < 0) return
    listRef.current?.querySelector(`[data-idx="${activeIdx}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIdx])

  const triggerClasses = twMerge(
 'flex h-10 w-full items-center justify-between gap-2 rounded-ctl border border-line bg-white text-left text-[13px] text-ink',
 'pr-9 hover:border-ink-3',
    Icon ? 'pl-10' : 'px-3',
 'focus:outline-none focus:ring-2 focus:ring-accent/25 focus:border-accent/60',
 'transition-colors duration-150',
 'disabled:cursor-not-allowed disabled:bg-canvas disabled:text-ink-2 disabled:hover:border-line',
    error && 'border-rose-soft',
    open && !className && 'border-accent/60 ring-2 ring-accent/25',
    (!selectedOption || selectedOption.value === '') && allowEmpty && 'text-ink-3',
    className
  )

  const menuPanel = (
    <div
      ref={menuRef}
      className={clsx(
 'fudge-pop flex flex-col overflow-hidden rounded-2xl border border-line bg-white p-2 shadow-[0_12px_32px_-8px_rgba(26,26,23,0.18)] outline-none',
        menuPortal
          ? 'fixed z-[200]'
          : clsx(
 'absolute left-0 right-0 z-50',
              menuCoords.placement === 'above' ? 'bottom-full mb-1' : 'top-full mt-1'
            ),
        listClassName
      )}
      style={
        menuPortal
          ? {
              top: menuCoords.top,
              bottom: menuCoords.bottom,
              left: menuCoords.left,
              width: menuCoords.width,
              maxHeight: menuCoords.maxHeight,
            }
          : { maxHeight: menuCoords.maxHeight }
      }
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={onMenuKeyDown}
    >
      {showSearch ? (
      <div className="mb-1 shrink-0">
        {addMode ? (
          <div className="flex items-center gap-2">
            <input
              ref={addInputRef}
              type="text"
              value={addInput}
              onChange={(event) => setAddInput(event.target.value)}
              placeholder="Enter industry name"
              className="min-w-0 flex-1 rounded-ctl border border-line py-2 px-2.5 text-sm text-ink placeholder:text-ink-3 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-accent/25"
              onKeyDown={(event) => {
                event.stopPropagation()
                if (event.key === 'Enter') {
                  event.preventDefault()
                  confirmCustomAdd(addInput)
                }
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setAddMode(false)
                  setAddInput('')
                }
              }}
            />
            <button
              type="button"
              title="Add industry"
              aria-label="Add industry"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-ctl bg-accent text-white hover:bg-accent/90 focus:outline-none focus:ring-2 focus:ring-accent/25"
              onClick={() => confirmCustomAdd(addInput)}
            >
              <Check className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Cancel"
              aria-label="Cancel add industry"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-ctl border border-line text-ink-2 hover:bg-canvas focus:outline-none focus:ring-2 focus:ring-accent/25"
              onClick={() => {
                setAddMode(false)
                setAddInput('')
              }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={searchPlaceholder}
                className="h-9 w-full rounded-ctl border border-line pl-8 pr-2 text-[13px] text-ink placeholder:text-ink-3 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/25"
              />
            </div>
            {allowCustom ? (
              <button
                type="button"
                title="Add industry"
                aria-label="Add industry"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-ctl border border-line text-accent hover:border-accent-soft hover:bg-accent-soft focus:outline-none focus:ring-2 focus:ring-accent/25"
                onClick={() => {
                  setAddMode(true)
                  setQuery('')
                }}
              >
                <Plus className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        )}
      </div>
      ) : null}
      <ul
        ref={listRef}
        tabIndex={-1}
        id={listboxId}
        role="listbox"
        aria-label={label || 'Options'}
        className={clsx('flex-1 space-y-0.5 outline-none', SCROLLABLE_OPTIONS_LIST_CLASS, listMaxHeight)}
        style={
          menuCoords.listMaxHeight != null
            ? { maxHeight: menuCoords.listMaxHeight }
            : undefined
        }
      >
        {filteredOptions.length === 0 && !customAddLabel ? (
          <li className="px-3 py-2 text-[13px] text-ink-3">No matches</li>
        ) : (
          filteredOptions.map((row, idx) => {
            const selected = row.value === normalizedValue
            return (
              <li key={row.value === '' ? '__empty__' : row.value} role="presentation">
                <button
                  type="button"
                  role="option"
                  data-idx={idx}
                  aria-selected={selected}
                  disabled={row.disabled}
                  onMouseEnter={() => setActiveIdx(idx)}
                  className={clsx(
 'flex h-9 w-full items-center gap-2 rounded-ctl px-3 text-left text-[13px] text-ink',
                    selected && 'font-medium',
                    activeIdx === idx ? 'bg-canvas' : 'hover:bg-canvas',
                    row.value === '' && 'text-ink-3',
                    row.disabled && 'cursor-not-allowed opacity-50'
                  )}
                  onClick={() => {
                    if (row.disabled) return
                    pick(row.value)
                  }}
                >
                  {row.leading ? <span className="flex shrink-0 items-center">{row.leading}</span> : null}
                  <span className="min-w-0 flex-1 truncate">{row.label}</span>
                  {selected ? <Check className="h-4 w-4 shrink-0 text-accent" strokeWidth={2.25} aria-hidden /> : null}
                </button>
              </li>
            )
          })
        )}
        {customAddLabel ? (
          <li role="presentation" className="border-t border-line">
            <button
              type="button"
              role="option"
              aria-selected={normalizedValue === customAddLabel}
              className="flex h-9 w-full items-center rounded-ctl px-3 text-left text-[13px] font-medium text-accent hover:bg-accent-soft"
              onClick={() => pick(customAddLabel, { isCustom: true })}
            >
              <span className="min-w-0 truncate">Add &ldquo;{customAddLabel}&rdquo;</span>
            </button>
          </li>
        ) : null}
      </ul>
    </div>
  )

  return (
    <div className={twMerge('w-full', containerClassName)} ref={rootRef} {...props}>
      {label ? (
        <label htmlFor={controlId} className="mb-1.5 block text-xs font-medium text-ink-2">
          {label}
          {required ? <span className="ml-1 text-rose-ink">*</span> : null}
        </label>
      ) : null}
      <div className="relative">
        {Icon ? (
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
            <Icon className="h-4 w-4 text-ink-3" />
          </div>
        ) : null}
        <button
          ref={triggerRef}
          id={controlId}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listboxId}
          className={triggerClasses}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault()
              setOpen(true)
            }
          }}
          onClick={() => {
            if (disabled) return
            setOpen((prev) => !prev)
            if (open) resetMenuState()
          }}
        >
          {selectedOption?.leading ? <span className="flex shrink-0 items-center">{selectedOption.leading}</span> : null}
          <span className="min-w-0 flex-1 truncate">{displayLabel}</span>
        </button>
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
          <ChevronDown
            className={clsx(
 'h-4 w-4 transition-transform',
              chevronClassName || 'text-ink-3',
              open && 'rotate-180'
            )}
          />
        </div>
        {open && !menuPortal ? menuPanel : null}
      </div>
      {open && menuPortal && typeof document !== 'undefined'
        ? createPortal(menuPanel, document.body)
        : null}
      {error ? <p className="mt-1 text-xs text-rose-ink">{error}</p> : null}
    </div>
  )
}

export function Select({
  label,
  error,
  options = [],
  placeholder = 'Select an option',
  /** When false, omits the empty placeholder option (for locked single-value fields). */
  allowEmpty = true,
  required = false,
  className,
  containerClassName,
  icon: Icon,
  onChange,
  /** Enable search + scrollable list. Defaults to true when there are more than 7 options. */
  searchable,
  searchPlaceholder = 'Search…',
  listMaxHeight = DEFAULT_LIST_MAX_HEIGHT,
  listClassName,
  menuPortal = true,
  chevronClassName,
  allowCustom = false,
  onCustomAdd,
  value,
  disabled,
  ...props
}) {
  const useSearchable = searchable ?? options.length >= SEARCHABLE_OPTION_THRESHOLD

  return (
    <SearchableSelect
      label={label}
      error={error}
      options={options}
      placeholder={placeholder}
      allowEmpty={allowEmpty}
      required={required}
      className={className}
      containerClassName={containerClassName}
      icon={Icon}
      onChange={onChange}
      value={value}
      disabled={disabled}
      searchable={useSearchable}
      searchPlaceholder={searchPlaceholder}
      listMaxHeight={listMaxHeight}
      listClassName={listClassName}
      menuPortal={menuPortal}
      chevronClassName={chevronClassName}
      allowCustom={allowCustom}
      onCustomAdd={onCustomAdd}
      {...props}
    />
  )
}

export default Select
