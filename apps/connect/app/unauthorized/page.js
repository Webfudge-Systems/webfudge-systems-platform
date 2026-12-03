export default function UnauthorizedPage() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6 text-center">
      <div>
        <h1 className="text-2xl font-semibold">Access denied</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-neutral-400">You do not have permission to view this page.</p>
        <a href="/" className="mt-6 inline-block rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white">Back to Connect</a>
      </div>
    </div>
  )
}
