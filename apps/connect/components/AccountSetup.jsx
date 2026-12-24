'use client'

import { Button } from '@webfudge/ui'
import { useState } from 'react'
import { ExternalLink } from 'lucide-react'

// Where to create the accounts Connect needs. Change a link here, not in the pages.
export const ACCOUNT_LINKS = {
  gupshup: { label: 'Create a Gupshup account', href: 'https://www.gupshup.io/' },
  gupshupSms: { label: 'Open Gupshup SMS (Enterprise)', href: 'https://enterprise.smsgupshup.com/' },
  dlt: [
    { label: 'Jio DLT', href: 'https://trueconnect.jio.com/' },
    { label: 'Airtel DLT', href: 'https://www.airtel.in/business/commercial-communication/' },
    { label: 'Vi DLT', href: 'https://www.vilpower.in/' },
    { label: 'BSNL DLT', href: 'https://www.ucc-bsnl.co.in/' },
  ],
}

/**
 * Account first, fields second. Shows the steps to create the provider account, each with a
 * button that opens the provider's sign-up in a new tab. "I already have the details" then reveals the
 * fields (children). It starts on the steps every time.
 */
export default function AccountSetup({ title, intro, steps, defaultReady = false, children }) {
  const [ready, setReady] = useState(defaultReady)
  const choose = setReady

  if (ready) {
    return (
      <div>
        {children}
        {!defaultReady && (
          <p className="mt-3 text-xs text-ink-2">
            Don&apos;t have the account yet?{' '}
            <button type="button" onClick={() => choose(false)} className="font-medium text-ink underline underline-offset-2">Show the steps</button>
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="mt-4">
      <p className="text-sm font-medium">{title}</p>
      {intro && <p className="mt-1 text-sm text-ink-2">{intro}</p>}
      <ol className="mt-4 space-y-3">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-3 rounded-ctl bg-canvas p-4">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-semibold text-white">{i + 1}</span>
            <div className="min-w-0">
              <p className="text-sm font-medium">{s.title}</p>
              <p className="mt-0.5 text-sm text-ink-2">{s.text}</p>
              {s.links?.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {s.links.map((l) => (
                    <Button key={l.href} as="a" href={l.href} target="_blank" rel="noopener noreferrer" variant="secondary" rounded="pill" size="sm">
                      {l.label}<ExternalLink className="ml-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4">
        <Button type="button" onClick={() => choose(true)} rounded="pill">I already have the details</Button>
      </div>
    </div>
  )
}
