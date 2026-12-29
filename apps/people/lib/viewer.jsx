'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@webfudge/auth'
import { peopleApi } from './api'
import { setTimeZone } from './format'

const Ctx = createContext(null)

/**
 * The signed-in person in Fudge People. Role and areas come from the server (GET /people/me), which also
 * enforces them, so the app never works out permissions on its own.
 */
export function ViewerProvider({ children }) {
  const { isAuthenticated, currentOrg } = useAuth()
  const orgId = currentOrg?.id
  const [state, setState] = useState({ me: null, error: null })
  const load = useCallback(() => peopleApi.me().then((me) => { setTimeZone(me.timeZone); setState({ me, error: null }) }).catch((error) => setState({ me: null, error })), [])
  useEffect(() => {
    setState({ me: null, error: null })
    if (isAuthenticated && orgId) load()
  }, [isAuthenticated, orgId, load])
  const value = useMemo(() => ({ ...state, reload: load, can: (area) => Boolean(state.me?.areas.includes(area)) }), [state, load])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** { me, error, reload, can(area) }. `me` is null until the first answer. */
export const useViewer = () => useContext(Ctx) || { me: null, error: null, can: () => false, reload: () => {} }
