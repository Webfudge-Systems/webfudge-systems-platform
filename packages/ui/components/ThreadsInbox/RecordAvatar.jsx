import { clsx } from 'clsx'
import { Avatar } from '../Avatar'
import { initials } from './threads'

/** The record's initials, with a small mark in the corner for what kind of record it is. */
export function RecordAvatar({ name, kind, size = 'lg', className }) {
  const Icon = kind?.icon
  return (
    <span className={clsx('relative inline-flex shrink-0', className)}>
      <Avatar size={size} fallback={initials(name)} className={kind?.tint} />
      {Icon ? (
        <span title={kind.label} className="absolute -bottom-0.5 -right-1 grid h-[18px] w-[18px] place-items-center rounded-full border border-line bg-white text-ink-2">
          <Icon className="h-2.5 w-2.5" aria-hidden />
        </span>
      ) : null}
    </span>
  )
}
