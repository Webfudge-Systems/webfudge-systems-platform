'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { LogOut } from 'lucide-react'
import { useAuth } from '@webfudge/auth'
import { Button, Card, FormSkeleton, Input, PasswordInput, ProfileHeaderCard, useSaid } from '@webfudge/ui'
import { initials, useHub } from '../../components/saas/HubShell'
import OrganizationsCard from '../../components/saas/OrganizationsCard'
import { Notice, Page } from '../../components/shared'
import { api } from '../../lib/saas'

/** Mounted once the person is known, so the fields start with their details in place. */
function ProfileForms({ user, org, reload }) {
  const router = useRouter()
  const { setUser, establishSession, logout, organizations } = useAuth()
  const [note, say] = useSaid()
  const [profile, setProfile] = useState({ firstName: user.firstName || '', lastName: user.lastName || '', phone: user.phone || '' })
  const [profileError, setProfileError] = useState(null)
  const [savingProfile, setSavingProfile] = useState(false)
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' })
  const [pwErrors, setPwErrors] = useState({})
  const [savingPw, setSavingPw] = useState(false)
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email
  const field = (key) => ({ value: profile[key], onChange: (e) => setProfile((p) => ({ ...p, [key]: e.target.value })) })
  const secret = (key) => ({ value: pw[key], onChange: (e) => setPw((p) => ({ ...p, [key]: e.target.value })), error: pwErrors[key] })

  const saveProfile = async (e) => {
    e.preventDefault()
    setSavingProfile(true)
    setProfileError(null)
    try {
      const res = await api('/api/auth/profile', { method: 'PUT', body: profile })
      setUser((u) => ({ ...(u || {}), ...res.user }))
      await reload()
      say('Your details are saved.')
    } catch (err) {
      setProfileError(err)
    } finally {
      setSavingProfile(false)
    }
  }

  const changePassword = async (e) => {
    e.preventDefault()
    setPwErrors({})
    if (pw.newPassword.length < 8 || !/[A-Za-z]/.test(pw.newPassword) || !/\d/.test(pw.newPassword)) {
      return setPwErrors({ newPassword: 'Use at least 8 characters, with letters and numbers.' })
    }
    setSavingPw(true)
    try {
      const res = await api('/api/auth/password/change', { method: 'POST', body: pw })
      establishSession({ jwt: res.jwt, user, organizations })
      setPw({ currentPassword: '', newPassword: '' })
      say('Your password is changed.')
    } catch (err) {
      setPwErrors({ [err.field || 'form']: err.message })
    } finally {
      setSavingPw(false)
    }
  }

  return (
    <>
      <ProfileHeaderCard
        name={name}
        initials={initials(name)}
        email={user.email}
        role={org ? <span className="capitalize">{org.role}</span> : null}
        organization={org?.name}
        actions={<Button variant="secondary" rounded="pill" className="gap-2" onClick={() => { logout(); router.replace('/login') }}><LogOut className="h-4 w-4" aria-hidden /> Sign out</Button>}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Your details" subtitle="Your team sees this name">
          <form onSubmit={saveProfile} noValidate className="space-y-4">
            <Notice error={profileError} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="First name" autoComplete="given-name" {...field('firstName')} />
              <Input label="Last name" autoComplete="family-name" {...field('lastName')} />
            </div>
            <Input label="Mobile (optional)" type="tel" autoComplete="tel" placeholder="+91 98765 43210" {...field('phone')} />
            <Input label="Email" value={user.email || ''} disabled readOnly hint="Contact support to change your email." className="bg-canvas text-ink-2" />
            <div className="flex justify-end"><Button type="submit" rounded="pill" loading={savingProfile}>Save details</Button></div>
          </form>
        </Card>

        <Card title="Password" subtitle="Changing it signs you out on your other devices" className="flex flex-col">
          <form onSubmit={changePassword} noValidate className="flex flex-1 flex-col gap-4">
            <Notice error={pwErrors.form} />
            <PasswordInput label="Current password" autoComplete="current-password" {...secret('currentPassword')} />
            <PasswordInput label="New password" autoComplete="new-password" hint="At least 8 characters, with letters and numbers." {...secret('newPassword')} />
            <div className="mt-auto flex justify-end"><Button type="submit" variant="secondary" rounded="pill" loading={savingPw}>Change password</Button></div>
          </form>
        </Card>
      </div>

      <OrganizationsCard subtitle="What you can do in each one depends on your role there" />
      {note}
    </>
  )
}

export default function ProfilePage() {
  const { user, reload, currentOrg, error } = useHub()
  return (
    <Page title="Profile" subtitle="Your details, password and organizations" breadcrumb={[{ label: 'Profile', href: '/profile' }]}>
      {user ? <ProfileForms key={user.id} user={user} org={currentOrg} reload={reload} /> : error ? <Notice error={error} /> : <FormSkeleton card />}
    </Page>
  )
}
