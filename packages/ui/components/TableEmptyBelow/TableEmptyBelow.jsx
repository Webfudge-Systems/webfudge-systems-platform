import { clsx } from 'clsx'
import { AnimatedValue } from '../AnimatedValue'
import { Skeleton } from '../../feedback/Skeleton'

/**
 * CRM-style "Showing N results" line above a data table. `loading` hides the count until it is known.
 */
export function TableResultsCount({ count, loading = false, className }) {
  if (loading) return <div className={clsx('flex h-5 items-center', className)}><Skeleton className="h-2.5 w-32" /></div>
  return (
    <div
      className={clsx(
        'text-sm',
        'text-ink-2',
        className
      )}
    >
      Showing{' '}
      <span
        className={clsx(
          'font-semibold',
          'text-ink'
        )}
      >
        <AnimatedValue value={count} />
      </span>{' '}
      result{count !== 1 ? 's' : ''}
    </div>
  )
}

/**
 * Empty block below a `Table` (border-t by default), matching CRM/PM list pages.
 * Pass `bordered={false}` for standalone empties (e.g. empty kanban shell).
 */
export function TableEmptyBelow({
  icon: Icon,
  title,
  description,
  action,
  bordered = true,
  className,
}) {
  return (
    <div
      className={clsx(
        'fudge-rise p-12 text-center',
        bordered && 'border-t border-line',
        className
      )}
    >
      {Icon ? (
        <div className="mb-2 text-ink-3">
          <Icon
            className="mx-auto mb-3 h-12 w-12 opacity-50"
            strokeWidth={1.25}
            aria-hidden
          />
        </div>
      ) : null}
      {title ? (
        <h3 className="mb-2 text-base font-semibold text-ink">{title}</h3>
      ) : null}
      {description ? (
        <p className="mb-4 text-sm text-ink-2">{description}</p>
      ) : null}
      {action ? <div>{action}</div> : null}
    </div>
  )
}
