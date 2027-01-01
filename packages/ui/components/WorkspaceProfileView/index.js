'use client'

/**
 * WorkspaceProfileView — shared read-only "View Profile" page for CRM / PM / Accounts / Invest.
 *
 * Each app passes its own PageHeader component (CRMPageHeader, etc.) so the
 * header keeps app-specific notification + search wiring.
 */

import { Building2, Mail, Shield, User as UserIcon } from 'lucide-react'
import {
  flattenUser,
  resolveUserDisplayName,
  resolveUserInitials,
  resolveUserRole,
  useAuth,
} from '@webfudge/auth'
import { Avatar } from '../Avatar'
import { Badge } from '../Badge'
import { Card } from '../Card'
import { InfoRow, InfoSection } from '../EntityDetailLayout'
import { DetailSkeleton } from '../../feedback'

function formatValue(value) {
  if (value === null || value === undefined) return '—'
  const str = String(value).trim()
  return str || '—'
}

function formatRoleLabel(role) {
  return String(role || 'User')
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Who is signed in, at the top of every profile page; `actions` sit on the right. */
export function ProfileHeaderCard({ name, initials, email, role, organization, actions }) {
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-5">
        <Avatar fallback={initials} alt={name} size="xl" />
        <div className="min-w-[12rem] flex-1">
          <h2 className="truncate text-xl font-semibold text-ink">{name}</h2>
          <p className="mt-0.5 truncate text-sm text-ink-2">{email}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm text-ink-2">
            {role ? <Badge variant="default" size="sm">{role}</Badge> : null}
            {organization ? <span className="truncate">{organization}</span> : null}
          </div>
        </div>
        {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
      </div>
    </Card>
  )
}

/**
 * @param {{ PageHeader: React.ComponentType<Record<string, unknown>> }} props
 */
export function WorkspaceProfileView({ PageHeader }) {
  const { user, currentOrg, loading } = useAuth()
  const flat = flattenUser(user)
  const displayName = resolveUserDisplayName(user)
  const initials = resolveUserInitials(user)
  const email = flat?.email || ''
  const username = flat?.username || ''
  const firstName = flat?.firstName || ''
  const lastName = flat?.lastName || ''

  const roleLabel = formatRoleLabel(
    currentOrg?.role || currentOrg?.roleName || currentOrg?.roleCode || resolveUserRole(user) || 'User'
  )
  const orgName = currentOrg?.name || 'Active workspace'
  const accessLevel = currentOrg?.accessLevel ? formatRoleLabel(currentOrg.accessLevel) : null
  const joinedAt = currentOrg?.joinedAt
    ? new Date(currentOrg.joinedAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null

  if (loading && !user) {
    return (
      <DetailSkeleton className="p-4 md:p-6" label="Loading profile" />
    )
  }

  return (
    <div className="min-h-full space-y-6 p-4 md:p-6">
      <PageHeader
        title="Profile"
        subtitle="Your account details for this workspace"
        breadcrumb={[{ label: 'Profile', href: '/profile' }]}
        showSearch={false}
        showActions={false}
      />

      <ProfileHeaderCard name={displayName} initials={initials} email={email || 'No email on file'} role={roleLabel} organization={orgName} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <InfoSection title="Personal" icon={UserIcon} isFirst>
            <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
              <InfoRow label="Full name" value={displayName} />
              <InfoRow label="Username" value={formatValue(username)} />
              <InfoRow label="First name" value={formatValue(firstName)} />
              <InfoRow label="Last name" value={formatValue(lastName)} />
              <InfoRow label="Email" value={formatValue(email)} icon={Mail} className="sm:col-span-2" />
            </div>
          </InfoSection>
        </Card>

        <Card>
          <InfoSection title="Workspace access" icon={Building2} isFirst>
            <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
              <InfoRow label="Organization" value={orgName} className="sm:col-span-2" />
              <InfoRow label="Role" value={roleLabel} icon={Shield} emphasize />
              <InfoRow label="Access level" value={formatValue(accessLevel)} />
              <InfoRow label="Member since" value={formatValue(joinedAt)} />
            </div>
            <p className="mt-5 text-xs text-ink-2">
              What you can open follows your role. Ask an admin of your organization if something looks wrong.
            </p>
          </InfoSection>
        </Card>
      </div>
    </div>
  )
}

export default WorkspaceProfileView
