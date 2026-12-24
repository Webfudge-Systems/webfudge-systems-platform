'use client'
import { useCallback, useEffect, useState } from 'react'

/** Loads data once and on demand: { data, error, loading, reload }. `data` stays null until the first answer. */
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: '', loading: true })
  const run = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: '' }))
    try {
      setState({ data: await fn(), error: '', loading: false })
    } catch (e) {
      setState((s) => ({ ...s, error: e?.message || "Something went wrong. Try again.", errorObj: e, loading: false }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(() => { run() }, [run])
  return { ...state, reload: run }
}
