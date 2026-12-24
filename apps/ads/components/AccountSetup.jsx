'use client'

import { Button } from '@webfudge/ui'
import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'

/**
 * Account first, fields second. Shows the steps to get a Meta ad account ready, each with a button that opens
 * the right Meta page in a new tab. "My ad account is ready" then reveals the connect step (children).
 * It starts on the steps every time.
 */
export default function AccountSetup({ title, intro, steps, defaultReady = false, children }) {
  const [ready, setReady] = useState(defaultReady)
  // The connected accounts load after the first render, so follow them once they arrive.
  useEffect(() => { if (defaultReady) setReady(true) }, [defaultReady])

  if (ready) {
    return (
      <div>
        {children}
        {!defaultReady && (
          <p className="mt-3 text-xs text-ink-2">
            Don&apos;t have an ad account yet?{' '}
            <Button variant="ghost" size="sm" rounded="pill" onClick={() => setReady(false)} className="!px-2 underline underline-offset-2">Show the steps</Button>
          </p>
        )}
      </div>
    )
  }

  return (
    <div>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {intro && <p className="mt-1 text-sm text-ink-2">{intro}</p>}
      <ol className="mt-4 space-y-3">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-3 rounded-ctl bg-canvas p-4">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-semibold text-white">{i + 1}</span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">{s.title}</p>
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
        <Button type="button" onClick={() => setReady(true)} rounded="pill">My ad account is ready</Button>
      </div>
    </div>
  )
}
