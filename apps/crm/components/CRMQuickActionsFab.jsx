'use client'

import { useRouter } from 'next/navigation'
import {
  Users,
  Phone,
  MessageCircle,
  FileText,
  Calendar,
  CheckSquare,
  Receipt,
} from 'lucide-react'
import { QuickActionsFab, IS_SAAS_PLATFORM } from '@webfudge/ui'
import { canWriteCRM } from '../lib/rbac'
import { isHiddenInSaas } from '../lib/saasHiddenRoutes'

const comingSoonHref = (feature) => `/coming-soon?feature=${encodeURIComponent(feature)}`

const ACTION_ITEMS = [
  {
    label: 'New Task',
    module: 'client_projects',
    icon: CheckSquare,
    href: '/clients/tasks',
    color: 'text-sky-ink',
    bgColor: 'bg-sky-soft',
    borderColor: 'border-sky-soft',
  },
  {
    label: 'New Meeting',
    module: 'meetings',
    icon: Calendar,
    href: '/meetings/new',
    color: 'text-sky-ink',
    bgColor: 'bg-sky-soft',
    borderColor: 'border-sky-soft',
  },
  {
    label: 'New Lead',
    module: 'leads',
    icon: Users,
    href: '/sales/lead-companies/new',
    color: 'text-accent',
    bgColor: 'bg-accent-soft',
    borderColor: 'border-accent-soft',
  },
  {
    label: 'New Proposal',
    module: 'proposals',
    icon: FileText,
    href: '/clients/proposals/new',
    color: 'text-sky-ink',
    bgColor: 'bg-sky-soft',
    borderColor: 'border-sky-soft',
  },
  {
    label: 'New Quote',
    module: 'proposals',
    icon: Receipt,
    href: '/clients/proposals/quote/new',
    color: 'text-sky-ink',
    bgColor: 'bg-sky-soft',
    borderColor: 'border-sky-soft',
  },
  {
    label: 'Log Call',
    module: 'leads',
    icon: Phone,
    href: IS_SAAS_PLATFORM ? '/calls' : comingSoonHref('Log Call'), // G17: the real call log on SaaS
    color: 'text-sky-600',
    bgColor: 'bg-sky-50',
    borderColor: 'border-sky-200',
  },
  {
    label: 'Send WhatsApp',
    module: 'leads',
    icon: MessageCircle,
    href: comingSoonHref('Send WhatsApp'),
    color: 'text-sage-ink',
    bgColor: 'bg-sage',
    borderColor: 'border-sage',
  },
]

export default function CRMQuickActionsFab() {
  const router = useRouter()

  const actions = ACTION_ITEMS.filter((item) => canWriteCRM(item.module) && !isHiddenInSaas(item.href)).map((item) => ({
    ...item,
    onClick: () => router.push(item.href),
  }))

  return <QuickActionsFab actions={actions} menuWidth="w-56" />
}
