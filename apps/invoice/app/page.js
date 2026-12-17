'use client'

import { FileText } from 'lucide-react'
import { INVOICE_SITE } from '../lib/site'

export default function HomePage() {
  return (
    <div className="flex min-h-full items-center justify-center px-6 py-20">
      <div className="max-w-md text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-50 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-300">
          <FileText className="h-7 w-7" aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">Welcome to {INVOICE_SITE.name}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-gray-600 dark:text-neutral-400">
          Your workspace is ready. Invoices, customers, items and payments are on the way and will
          appear in the sidebar as they ship.
        </p>
      </div>
    </div>
  )
}
