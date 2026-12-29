import { Suspense } from 'react'
import { PageSkeleton } from '@webfudge/ui'

export default function MyTasksLayout({ children }) {
  return (
    <Suspense
      fallback={
        <PageSkeleton header className="p-4 md:p-6" label="Loading" />
      }
    >
      {children}
    </Suspense>
  )
}
