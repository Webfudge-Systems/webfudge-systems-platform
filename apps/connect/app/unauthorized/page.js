import { Button } from '@webfudge/ui'

export const metadata = { title: 'Access denied' }

export default function UnauthorizedPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-6 text-center">
      <div className="max-w-sm rounded-card bg-white p-8 shadow-card">
        <img src="/favicon/web-app-manifest-192x192.png" alt="Webfudge Systems" className="mx-auto h-12 w-12 rounded-ctl" />
        <h1 className="mt-4 text-2xl font-semibold text-ink">Access denied</h1>
        <p className="mb-6 mt-2 text-sm text-ink-2">You do not have permission to view this page.</p>
        <a href="/"><Button rounded="pill">Back to Connect</Button></a>
      </div>
    </div>
  )
}
