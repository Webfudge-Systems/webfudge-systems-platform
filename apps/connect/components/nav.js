import { Home, Inbox, BarChart3, Megaphone, Workflow, ShoppingBag, Settings, PenLine, FileText, Bot, Wallet, Phone, Mail, MessageSquare, Radio, Link2, ShieldCheck } from 'lucide-react'

/** Sidebar rows. A row with `children` opens the right-hand panel, as Grow's sections do. */
export const NAV = [
  { id: 'home', label: 'Home', href: '/', icon: Home, area: 'inbox' },
  { id: 'inbox', label: 'Inbox', href: '/inbox', icon: Inbox, area: 'inbox' },
  {
    id: 'marketing',
    label: 'Marketing',
    icon: Megaphone,
    children: [
      { label: 'Broadcasts', href: '/campaigns', icon: Megaphone, area: 'campaigns' },
      { label: 'Campaign writer', href: '/campaigns/writer', icon: PenLine, area: 'campaigns' },
      { label: 'Templates', href: '/templates', icon: FileText, area: 'templates' },
    ],
  },
  {
    id: 'automation',
    label: 'Automation',
    icon: Workflow,
    children: [
      { label: 'Chatbot flows', href: '/flows', icon: Workflow, area: 'templates' },
      { label: 'AI agent', href: '/settings/ai-agent', icon: Bot, area: 'settings' },
    ],
  },
  { id: 'catalog', label: 'Catalog & orders', href: '/catalog', icon: ShoppingBag, area: 'inbox' },
  { id: 'analytics', label: 'Analytics', href: '/analytics', icon: BarChart3, area: 'analytics' },
]

/** Settings tabs, shown across the top of every settings page. */
export const SETTINGS_TABS = [
  { key: '/settings', label: 'Consent', icon: ShieldCheck },
  { key: '/settings/channels', label: 'Channels', icon: Radio },
  { key: '/settings/whatsapp', label: 'WhatsApp', icon: Phone },
  { key: '/settings/website-chat', label: 'Website chat', icon: MessageSquare },
  { key: '/settings/email-sms', label: 'Email & SMS', icon: Mail },
  { key: '/settings/crm-sync', label: 'CRM sync', icon: Link2 },
  { key: '/settings/billing', label: 'Billing', icon: Wallet },
]

export const SETTINGS_ROW = { id: 'settings', label: 'Settings', href: '/settings', icon: Settings, area: 'settings' }
