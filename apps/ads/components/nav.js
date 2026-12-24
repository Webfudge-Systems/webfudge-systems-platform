import { Home, Megaphone, Library, Image as ImageIcon, Users, BarChart3, UserPlus, Settings, PlugZap } from 'lucide-react'

/** Sidebar rows. A row with `children` opens the right-hand panel, as Grow's sections do. */
export const NAV = [
  { id: 'home', label: 'Home', href: '/', icon: Home, area: 'overview' },
  { id: 'campaigns', label: 'Campaigns', href: '/campaigns', icon: Megaphone, area: 'campaigns' },
  {
    id: 'library',
    label: 'Library',
    icon: Library,
    children: [
      { label: 'Creatives', href: '/creatives', icon: ImageIcon, area: 'creatives' },
      { label: 'Audiences', href: '/audiences', icon: Users, area: 'audiences' },
    ],
  },
  { id: 'leads', label: 'Leads', href: '/leads', icon: UserPlus, area: 'leads' },
  { id: 'reports', label: 'Reports', href: '/reports', icon: BarChart3, area: 'reports' },
]

/** Below the "System" label. */
export const SYSTEM_NAV = [
  { id: 'accounts', label: 'Ad accounts', href: '/accounts', icon: PlugZap, area: 'accounts' },
  { id: 'settings', label: 'Settings', href: '/settings', icon: Settings, area: 'settings' },
]

/** Settings tabs, shown across the top of every settings page. */
export const SETTINGS_TABS = [
  { key: '/settings', label: 'Ad accounts' },
  { key: '/settings/billing', label: 'Billing and plan' },
  { key: '/settings/team', label: 'Team and roles' },
]
