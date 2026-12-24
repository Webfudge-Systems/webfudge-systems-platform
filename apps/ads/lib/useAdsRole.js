'use client'
import { useAuth } from '@webfudge/auth'
import { adsRoleFor, adsCan } from './roles'

/** Ads role of the signed-in user in the active organization, plus a `can(area)` helper. */
export function useAdsRole() {
  const { user, currentOrg } = useAuth()
  if (!currentOrg) return { role: null, org: null, can: () => false }
  const isOwner = Boolean(currentOrg.isOwner) || (currentOrg.ownerId != null && currentOrg.ownerId === user?.id)
  const role = adsRoleFor({ name: currentOrg.role, code: currentOrg.roleCode }, { isOwner })
  return { role, org: currentOrg, can: (area) => adsCan(role, area) }
}
