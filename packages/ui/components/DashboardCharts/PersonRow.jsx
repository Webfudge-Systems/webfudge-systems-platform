'use client'

import Link from 'next/link'
import { Avatar } from '../Avatar'

/**
 * List row: avatar, name, muted subtitle, trailing value; `children` sit under the name (a bar, say).
 * Pass `href` to make the name a link, or `onClick` to make the whole name block a button.
 */
export default function PersonRow({ initials, name, subtitle, trailing, href, onClick, children }) {
  const Text = href ? Link : onClick ? 'button' : 'div'
  const textProps = href ? { href } : onClick ? { type: 'button', onClick } : {}

  return (
    <div className="flex items-center gap-3 py-3">
      <Avatar size="lg" fallback={initials} alt={name} className="!bg-canvas !text-ink" />
      <div className="min-w-0 flex-1">
        <Text {...textProps} className={`block w-full min-w-0 text-left ${href || onClick ? 'group' : ''}`}>
          <span className="block truncate text-sm font-semibold text-ink group-hover:text-accent" title={typeof name === 'string' ? name : undefined}>
            {name}
          </span>
          {subtitle ? <span className="block truncate text-xs text-ink-3">{subtitle}</span> : null}
        </Text>
        {children}
      </div>
      {trailing ? <div className="shrink-0 text-right">{trailing}</div> : null}
    </div>
  )
}
