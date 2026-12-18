'use client'

import { useCallback, useEffect, useState } from 'react'

/** Loads data from an async fn; exposes reload. */
export function useApi(fn, deps = []) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try { setData(await fn()) } catch (e) { setError(e) } finally { setLoading(false) }
  }, deps)
  useEffect(() => { load() }, [load])
  return { data, error, loading, reload: load }
}
