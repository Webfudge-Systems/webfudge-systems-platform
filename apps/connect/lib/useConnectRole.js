'use client'
import { useAuth } from '@webfudge/auth'
import { connectRoleFor } from './roles'

/** Connect role of the signed-in user in the active organization. */
export function useConnectRole() {
  const { user, currentOrg } = useAuth()
  if (!currentOrg) return { role: null, org: null }
  const isOwner = Boolean(currentOrg.isOwner) || (currentOrg.ownerId != null && currentOrg.ownerId === user?.id)
  const role = connectRoleFor({ name: currentOrg.role, code: currentOrg.roleCode }, { isOwner })
  return { role, org: currentOrg }
}
