import { Award, Banknote, BookOpen, CalendarCheck, CalendarDays, ClipboardList, Clock, FileText, Home, Inbox, Laptop, LifeBuoy, Mail, Network, Receipt, Settings, Activity, UserRound, Users, Wallet } from 'lucide-react'

/** Sidebar rows. A row with `children` opens the right-hand panel, as Grow's sections do. */
export const NAV = [
  { id: 'home', label: 'Home', href: '/', icon: Home, area: 'self' },
  { id: 'approvals', label: 'Approvals', href: '/approvals', icon: Inbox, area: 'approvals' },
  {
    id: 'people',
    label: 'People',
    icon: Users,
    children: [
      { label: 'Directory', href: '/people', icon: Users, area: 'directory' },
      { label: 'Org chart', href: '/org-chart', icon: Network, area: 'directory' },
      { label: 'Joining and leaving', href: '/checklists', icon: ClipboardList, area: 'hr' },
      { label: 'Assets', href: '/assets', icon: Laptop, area: 'hr' },
      { label: 'Letters', href: '/letters', icon: Mail, area: 'hr' },
    ],
  },
  {
    id: 'time',
    label: 'Time',
    icon: Clock,
    children: [
      { label: 'Attendance', href: '/attendance', icon: CalendarCheck, area: 'self' },
      { label: 'Leave', href: '/leave', icon: CalendarDays, area: 'self' },
    ],
  },
  {
    id: 'pay',
    label: 'Pay',
    icon: Wallet,
    children: [
      { label: 'Payroll', href: '/payroll', icon: Banknote, area: 'payroll' },
      { label: 'My payslips', href: '/payslips', icon: FileText, area: 'self' },
      { label: 'Expenses', href: '/expenses', icon: Receipt, area: 'self' },
    ],
  },
  { id: 'performance', label: 'Performance', href: '/performance', icon: Award, area: 'self' },
  { id: 'signals', label: 'Team signals', href: '/signals', icon: Activity, area: 'team' },
  { id: 'policies', label: 'Policies', href: '/policies', icon: BookOpen, area: 'self' },
  { id: 'helpdesk', label: 'Helpdesk', href: '/helpdesk', icon: LifeBuoy, area: 'self' },
]

/** Below the "System" label. */
export const SYSTEM_NAV = [
  { id: 'me', label: 'My profile', href: '/me', icon: UserRound, area: 'self' },
  { id: 'settings', label: 'Settings', href: '/settings', icon: Settings, area: 'settings' },
]

export const PAYROLL_TABS = [
  { key: '/payroll', label: 'Runs' },
  { key: '/payroll/salaries', label: 'Salaries' },
  { key: '/payroll/adjustments', label: 'Additions and deductions' },
]

export const SETTINGS_TABS = [
  { key: '/settings', label: 'Work week' },
  { key: '/settings/leave', label: 'Leave types' },
  { key: '/settings/holidays', label: 'Holidays' },
  { key: '/settings/shifts', label: 'Shifts' },
  { key: '/settings/payroll', label: 'Payroll rules' },
  { key: '/settings/billing', label: 'Billing and plan' },
]
