'use client'

import { MessageCircle } from 'lucide-react'
import { CONNECT_SITE } from '../lib/site'

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Good Morning'
  if (h < 18) return 'Good Afternoon'
  return 'Good Evening'
}

export default function HomePage() {
  return (
    <div className="min-h-full space-y-4 p-4">
      <header className="flex items-center justify-between border-b border-line pb-4">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          {greeting()}
        </h1>
      </header>
      <div className="flex items-center justify-center rounded-card bg-white px-6 py-16 shadow-card">
        <div className="max-w-md text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent">
            <MessageCircle className="h-7 w-7" aria-hidden="true" />
          </span>
          <h2 className="mt-5 text-lg font-semibold text-ink">Welcome to {CONNECT_SITE.name}</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-2 dark:text-ink-3">
            Connect your WhatsApp number to start a shared inbox with your team. Templates, broadcasts and
            flows appear in the sidebar as you set them up.
          </p>
        </div>
      </div>
    </div>
  )
}
