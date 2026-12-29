'use client'

import { useState } from 'react'
import { usePathname } from 'next/navigation'
import { SIDEBAR_CLASS, SidebarBrandHeader, SidebarGroupLabel, SidebarNavRow, SidebarSectionPanel } from '@webfudge/ui'
import { PEOPLE_SITE } from '../lib/site'
import { useViewer } from '../lib/viewer'
import { NAV, SYSTEM_NAV } from './nav'

/** The standard Grow / Projects sidebar (white, pill rows, right-hand group panel) built from the shared parts. */
export default function PeopleSidebar({ onToggle }) {
  const pathname = usePathname()
  const { can } = useViewer()
  const [sectionId, setSectionId] = useState(null)

  const rows = NAV.map((n) => (n.children ? { ...n, children: n.children.filter((c) => can(c.area)) } : n)).filter((n) => (n.children ? n.children.length : can(n.area)))
  const system = SYSTEM_NAV.filter((n) => can(n.area))

  // The most specific link wins, so /settings/billing lights up Settings, not Home.
  const links = [...rows, ...system].flatMap((n) => (n.children ? n.children.map((c) => ({ href: c.href, id: n.id })) : [{ href: n.href, id: n.id }]))
  const current = links
    .filter((l) => (l.href === '/' ? pathname === '/' : pathname === l.href || pathname.startsWith(`${l.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]
  const open = rows.find((n) => n.id === sectionId)

  const row = (n, group) => (
    <SidebarNavRow
      key={n.id}
      label={n.label}
      icon={n.icon}
      active={current?.id === n.id}
      href={n.children ? undefined : n.href}
      chevron={Boolean(n.children)}
      onClick={() => setSectionId(n.id)}
    />
  )

  return (
    <>
      <div className={SIDEBAR_CLASS}>
        <SidebarBrandHeader logoPath={PEOPLE_SITE.logoPath} productName={PEOPLE_SITE.name} companyName={PEOPLE_SITE.brandName} onToggle={onToggle} />
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4">
          <nav aria-label="People" className="flex flex-col gap-0.5 pt-3">{rows.map(row)}</nav>
          {system.length > 0 && (
            <>
              <SidebarGroupLabel>System</SidebarGroupLabel>
              <nav aria-label="System" className="flex flex-col gap-0.5">{system.map(row)}</nav>
            </>
          )}
        </div>
      </div>
      <SidebarSectionPanel isOpen={Boolean(open?.children)} title={open?.label} items={open?.children || []} currentHref={current?.href} onClose={() => setSectionId(null)} onNavigate={() => setSectionId(null)} />
    </>
  )
}
