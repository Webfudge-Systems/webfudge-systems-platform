'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChevronLeft, X } from 'lucide-react'

export default function SubSidebar({
  isOpen,
  onClose,
  currentSection,
  navigationData,
  onNavigate,
}) {
  const pathname = usePathname()

  const isActive = (href) => {
    if (!href || href === '/') return pathname === '/'
    return pathname.startsWith(href)
  }

  const renderNavigationItem = (item) => {
    const isItemActive = isActive(item.href)

    if (!item.href) return null

    return (
      <Link
        key={item.id}
        href={item.href}
        onClick={() => onNavigate(item.href)}
        className={`group flex items-center gap-3 rounded-full px-3.5 py-2.5 text-sm font-medium transition-colors ${
          isItemActive ? 'bg-canvas text-ink' : 'text-ink-2 hover:bg-canvas/70 hover:text-ink'
        }`}
      >
        {item.icon && (
          <item.icon
            className={`h-[18px] w-[18px] ${isItemActive ? 'text-accent' : 'text-ink-2 group-hover:text-ink'}`}
            strokeWidth={1.75}
          />
        )}
        <span>{item.label}</span>
      </Link>
    )
  }

  if (!isOpen || !currentSection) return null

  const sectionData = navigationData.find((item) => item.id === currentSection)

  if (!sectionData) return null

  const panel = (
    <>
      <div className="flex items-center justify-between px-5 pb-3 pt-5">
        <div className="flex items-center gap-3">
          <button
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-canvas text-ink-2 transition-colors hover:text-ink"
            aria-label="Back"
          >
            <ChevronLeft className="h-[18px] w-[18px]" />
          </button>
          <div>
            <h2 className="text-base font-semibold capitalize text-ink">{sectionData.label}</h2>
            <p className="text-xs text-ink-3">Navigation</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-canvas text-ink-2 transition-colors hover:text-ink"
          aria-label="Close"
        >
          <X className="h-[18px] w-[18px]" />
        </button>
      </div>
      <div className="max-h-[calc(100vh-110px)] space-y-0.5 overflow-y-auto px-3 pb-4">
        {sectionData.children?.map((item) => renderNavigationItem(item))}
      </div>
    </>
  )

  return (
    <>
      {/* Mobile Overlay */}
      <div className="fixed inset-0 z-40 lg:hidden">
        <div className="fixed inset-0 bg-ink/30 transition-opacity" onClick={onClose} />
        <div className="fixed bottom-4 right-4 top-4 w-80 transform rounded-card bg-white shadow-card transition-transform duration-300 ease-in-out">
          {panel}
        </div>
      </div>

      {/* Desktop Sub Sidebar */}
      <div className="hidden lg:block">
        {isOpen && <div className="fixed inset-0 z-50 bg-ink/20" onClick={onClose} />}
        <div
          className={`fixed bottom-4 right-4 top-4 z-[60] w-80 transform overflow-hidden rounded-card bg-white shadow-card transition-transform duration-300 ease-in-out ${
            isOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          {panel}
        </div>
      </div>
    </>
  )
}
