'use client'
import { useCallback, useEffect, useRef, useState } from 'react'

/** Loads data once and on demand: { data, error, loading, reload }. `data` stays null until the first answer. */
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const latest = useRef(0)
  const run = useCallback(async () => {
    const turn = ++latest.current // a slow answer for the previous month must not replace this one
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const data = await fn()
      if (turn === latest.current) setState({ data, error: null, loading: false })
    } catch (error) {
      if (turn === latest.current) setState((s) => ({ ...s, error, loading: false }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(() => {
    run()
    return () => { latest.current++ }
  }, [run])
  return { ...state, reload: run }
}

/** Runs a button's request: { busy (its key), error, run(key, fn) }. `after` runs when it worked. */
export function useAction(after) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(null)
  const run = async (key, fn) => {
    setBusy(key)
    setError(null)
    try {
      const out = await fn()
      await after?.(out)
      return out
    } catch (e) {
      setError(e)
      return undefined
    } finally {
      setBusy('')
    }
  }
  return { busy, error, run, setError }
}
