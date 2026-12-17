import { clsx } from 'clsx'
import { Card } from '../Card'

export function FormSectionCard({
  icon: Icon,
  title,
  description,
  children,
  className,
  cardClassName,
  iconContainerClassName,
  iconClassName,
  headerClassName,
  headerAction,
}) {
  return (
    <Card
      variant="elevated"
      padding={false}
      className={clsx('p-6', cardClassName, className)}
    >
      <div
        className={clsx(
          'flex items-start justify-between gap-3',
          headerAction ? 'mb-4' : 'mb-6',
          headerClassName
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {Icon ? (
            <div
              className={clsx(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
                'bg-accent-soft',
                iconContainerClassName
              )}
            >
              <Icon className={clsx('h-5 w-5 text-accent', iconClassName)} />
            </div>
          ) : null}
          <div className="min-w-0">
            {title ? (
              <h3
                className="text-base font-semibold text-ink"
              >
                {title}
              </h3>
            ) : null}
            {description ? (
              <p
                className="text-xs text-ink-3"
              >
                {description}
              </p>
            ) : null}
          </div>
        </div>
        {headerAction ? <div className="shrink-0">{headerAction}</div> : null}
      </div>
      {children}
    </Card>
  )
}

export default FormSectionCard
