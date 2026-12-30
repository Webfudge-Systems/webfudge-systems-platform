'use client'

import Link from 'next/link'
import Image from 'next/image'
import { ChevronLeft, ChevronRight, PanelLeftClose, X } from 'lucide-react'
import { SidebarProductBranding } from '../LoginBrandCorner'

/**
 * The standard Fudge OS sidebar parts (white sidebar, pill rows, right-hand group panel), exactly the look of
 * Grow and Projects, so a new app composes them instead of copying a 500-line sidebar:
 *
 *   <aside className={SIDEBAR_CLASS}>
 *     <SidebarBrandHeader {...branding} onToggle={onToggle} />
 *     <nav><SidebarNavRow … /></nav>
 *   </aside>
 *   <SidebarSectionPanel … />   // opens on the right when a row with a group is chosen
 */

export const SIDEBAR_CLASS =
  'flex h-full min-h-0 w-64 flex-shrink-0 flex-col overflow-hidden border-r border-line bg-white'

/** The sidebar frame. `collapsed` narrows it to an icon rail (rows then show only icons). */
export function SidebarShell({ collapsed = false, children }) {
  return (
    <div className={`${collapsed ? 'w-20' : 'w-64'} flex h-full min-h-0 flex-shrink-0 flex-col overflow-hidden border-r border-line bg-white transition-[width] duration-300`}>
      {children}
    </div>
  )
}

const rowClass = (active, collapsed) =>
  `fudge-press group relative isolate flex w-full items-center rounded-full text-sm font-medium transition-colors ${
    collapsed ? 'h-11 w-11 justify-center' : 'gap-3 px-3 py-2.5'
  } ${active ? 'text-ink' : 'text-ink-2 hover:bg-canvas/70 hover:text-ink'}`

/**
 * One sidebar row: a link when `href` is given, otherwise a button (rows that open a group panel set `chevron`).
 * `badge` is a count shown as a soft pill (a dot when collapsed); `tag` is a small muted label such as "Soon"; `leading` replaces the icon, e.g. a project initial.
 */
export function SidebarNavRow({ label, icon: Icon, leading = null, href, active = false, onClick, chevron = false, collapsed = false, badge = 0, tag = null, title }) {
  const icon = leading || (Icon ? <Icon className={`h-[18px] w-[18px] shrink-0 transition duration-200 group-hover:scale-110 ${active ? 'text-accent' : 'text-ink-2 group-hover:text-ink'}`} strokeWidth={1.75} /> : null)
  const content = (
    <>
      {active ? <span aria-hidden="true" className="fudge-pop absolute inset-0 -z-10 rounded-full bg-canvas" /> : null}
      {badge > 0 ? (
        <span className="relative inline-flex">
          {icon}
          {collapsed ? <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-accent" /> : null}
        </span>
      ) : icon}
      {!collapsed && <span className="flex-1 truncate text-left">{label}</span>}
      {!collapsed && badge > 0 ? (
        <span className="grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-accent-soft px-1.5 text-[11px] font-semibold tabular-nums text-accent">
          {badge > 9 ? '9+' : badge}
        </span>
      ) : null}
      {!collapsed && tag ? <span className="shrink-0 rounded-pill bg-canvas px-2 py-0.5 text-[10px] font-medium text-ink-3">{tag}</span> : null}
      {!collapsed && chevron ? <ChevronRight className="h-4 w-4 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" /> : null}
    </>
  )
  if (href) {
    return (
      <Link href={href} className={rowClass(active, collapsed)} aria-current={active ? 'page' : undefined} title={title || (collapsed ? label : undefined)}>
        {content}
      </Link>
    )
  }
  return (
    <button type="button" onClick={onClick} aria-haspopup={chevron ? 'dialog' : undefined} className={rowClass(active, collapsed)} title={title || (collapsed ? label : undefined)}>
      {content}
    </button>
  )
}

/**
 * The rows a person can open. A group (item with `children`) keeps only its visible pages; with one page left it
 * becomes that page, because a group of one is just an extra click, and with none it disappears.
 */
export function visibleNavItems(items, canSee) {
  return items.flatMap((item) => {
    if (!item.children) return canSee(item) ? [item] : []
    const children = item.children.filter(canSee)
    return children.length > 1 ? [{ ...item, children }] : children
  })
}

/** A small group heading. Hidden in the collapsed rail. `action` is an optional control on the right (e.g. a + button). */
export function SidebarGroupLabel({ children, action = null, collapsed = false }) {
  if (collapsed) return null
  return (
    <div className="flex items-center justify-between px-3 pb-1.5 pt-5">
      <p className="text-[11px] font-medium text-ink-3">{children}</p>
      {action}
    </div>
  )
}

/** Logo + product name + hide-sidebar toggle. */
export function SidebarBrandHeader({ logoPath, productName, companyName, homeHref = '/', onToggle, collapsed = false }) {
  return (
    <div className="shrink-0 px-4 pb-2 pt-5">
      <div className={`flex gap-2 ${collapsed ? 'flex-col items-center' : 'items-center justify-between'}`}>
        {collapsed ? (
          <Link href={homeHref} className="flex shrink-0" aria-label={`${productName} home`}>
            <Image src={logoPath} alt={companyName || productName} width={32} height={32} className="h-8 w-8 object-contain" priority />
          </Link>
        ) : (
          <Link href={homeHref} className="flex min-w-0 flex-1 items-center gap-2.5" aria-label={`${productName} home`}>
            <Image src={logoPath} alt={companyName || productName} width={40} height={40} className="h-10 w-10 shrink-0 object-contain" priority />
            <SidebarProductBranding productName={productName} companyName={companyName} />
          </Link>
        )}
        {onToggle ? (
          <button
            type="button"
            onClick={onToggle}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-white text-ink-2 transition-colors hover:text-ink"
            aria-label="Hide sidebar"
          >
            <PanelLeftClose className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        ) : null}
      </div>
    </div>
  )
}

/** The right-hand panel a grouped row opens: back + close buttons, then the group's links. */
/** `isActive(item)` overrides the default exact match on `currentHref` (e.g. prefix matching). */
export function SidebarSectionPanel({ isOpen, onClose, title, items = [], currentHref, isActive, onNavigate }) {
  if (!isOpen) return null
  const circle = 'flex h-9 w-9 items-center justify-center rounded-full bg-canvas text-ink-2 transition-colors hover:text-ink'
  return (
    <div onKeyDown={(e) => e.key === 'Escape' && onClose?.()}>
      <div className="fudge-fade fixed inset-0 z-50 bg-ink/20" onClick={onClose} />
      <div role="dialog" aria-label={title} className="fudge-panel fixed bottom-4 right-4 top-4 z-[60] w-80 overflow-hidden rounded-card bg-white shadow-card">
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <div className="flex items-center gap-3">
            <button type="button" onClick={onClose} className={circle} aria-label="Back" autoFocus>
              <ChevronLeft className="h-[18px] w-[18px]" />
            </button>
            <div>
              <h2 className="text-base font-semibold capitalize text-ink">{title}</h2>
              <p className="text-xs text-ink-3">Navigation</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className={circle} aria-label="Close">
            <X className="h-[18px] w-[18px]" />
          </button>
        </div>
        <nav data-entering="" className="fudge-rows max-h-[calc(100vh-110px)] space-y-0.5 overflow-y-auto px-3 pb-4">
          {items.map((item, index) => {
            const active = isActive ? isActive(item) : currentHref === item.href
            return (
              <Link
                key={item.href}
                href={item.href}
                style={{ '--i': index }}
                onClick={() => onNavigate?.(item.href)}
                className={`fudge-press group flex items-center gap-3 rounded-full px-3.5 py-2.5 text-sm font-medium transition-colors ${active ? 'bg-canvas text-ink' : 'text-ink-2 hover:bg-canvas/70 hover:text-ink'}`}
              >
                {item.icon ? <item.icon className={`h-[18px] w-[18px] transition duration-200 group-hover:scale-110 ${active ? 'text-accent' : 'text-ink-2 group-hover:text-ink'}`} strokeWidth={1.75} /> : null}
                <span>{item.label}</span>
              </Link>
            )
          })}
        </nav>
      </div>
    </div>
  )
}
