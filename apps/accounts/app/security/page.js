'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { authService } from '@webfudge/auth'
import { Card, Checkbox, FormSkeleton, Input, Select, useSaid } from '@webfudge/ui'
import { Notice, Page, SaveBar } from '../../components/shared'
import { isOrganizationAdmin } from '../../lib/accountsAccess'
import { organizationService } from '../../lib/api'
import {
  buildSecuritySettingsPayload,
  EMPTY_SECURITY_FORM,
  securityFormsEqual,
  securitySettingsToForm,
  SESSION_TIMEOUT_OPTIONS,
} from '../../lib/securitySettings'

function roleDisplayLabel(org, fallbackRole) {
  return (
    org?.currentRole ||
    fallbackRole?.name ||
    org?.currentRoleCode ||
    fallbackRole?.code ||
 ''
  )
}

export default function SecurityPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [note, say] = useSaid()
  const [error, setError] = useState('')
  const [canManage, setCanManage] = useState(false)
  const [currentRole, setCurrentRole] = useState('')
  const [form, setForm] = useState({ ...EMPTY_SECURITY_FORM })
  const [savedForm, setSavedForm] = useState({ ...EMPTY_SECURITY_FORM })

  const isDirty = useMemo(() => !securityFormsEqual(form, savedForm), [form, savedForm])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')

    const clientAdmin = isOrganizationAdmin()
    const clientRole = authService.getCurrentOrgRole()

    if (!clientAdmin) {
      router.replace('/unauthorized')
      return
    }

    setCanManage(true)
    setCurrentRole(roleDisplayLabel(null, clientRole))

    try {
      let org = null
      try {
        const orgResponse = await organizationService.getCurrent()
        org = orgResponse?.data ?? orgResponse
        setCurrentRole(roleDisplayLabel(org, clientRole))
        if (org?.canManageSecuritySettings === false && !clientAdmin) {
          router.replace('/unauthorized')
          return
        }
        setCanManage(Boolean(org?.canManageSecuritySettings ?? clientAdmin))
      } catch (orgErr) {
        if (!clientAdmin) throw orgErr
        setCanManage(true)
      }

      try {
        const securityPayload = await organizationService.getSecuritySettings()
        const settings = securityPayload?.data ?? securityPayload ?? {}
        const nextForm = securitySettingsToForm(settings)
        setForm(nextForm)
        setSavedForm(nextForm)
      } catch (settingsErr) {
        if (!clientAdmin) throw settingsErr
        const defaults = securitySettingsToForm({})
        setForm(defaults)
        setSavedForm(defaults)
        setError(settingsErr?.message || 'Failed to load security settings')
      }
    } catch (err) {
      setCanManage(clientAdmin)
      setError(err?.message || 'Failed to load security settings')
    } finally {
      setLoading(false)
    }
  }, [router])

  useEffect(() => {
    load()
  }, [load])

  const setField = (key, value) => {
    setError('')
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const save = async () => {
    if (!canManage) return
    setSaving(true)
    setError('')
    try {
      const payload = buildSecuritySettingsPayload(form)
      await organizationService.updateSecuritySettings(payload)
      const nextForm = securitySettingsToForm(payload)
      setForm(nextForm)
      setSavedForm(nextForm)
      say('Security settings are saved.')
    } catch (err) {
      setError(err?.message || 'Failed to save security settings')
    } finally {
      setSaving(false)
    }
  }

  const resetForm = () => {
    setForm(savedForm)
    setError('')
  }

  const locked = !canManage || saving
  return (
    <Page title="Security" subtitle="How people sign in, and for how long" breadcrumb={[{ label: 'Security', href: '/security' }]}>
      {error ? <Notice error={error} /> : null}
      {loading ? <FormSkeleton card /> : (
        <>
          {!canManage ? <Notice>You can look but not change these. Your role is {currentRole || 'Member'}; ask an admin to update them.</Notice> : null}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Signing in" subtitle="What everyone in your organization needs to sign in">
              <div className="space-y-5">
                <Checkbox label="Ask for a second step" description="People confirm it is them with a code, also called MFA" checked={form.requireMfa} disabled={locked} onChange={(v) => setField('requireMfa', v)} />
                <Checkbox label="Allow email and password" description="Turn off when everyone signs in another way" checked={form.allowPasswordLogin} disabled={locked} onChange={(v) => setField('allowPasswordLogin', v)} />
                <Input label="Shortest password allowed" hint="Number of characters, from 6 to 128" type="number" min={6} max={128} value={String(form.passwordMinLength)} disabled={locked} onChange={(e) => setField('passwordMinLength', e.target.value)} />
              </div>
            </Card>
            <Card title="Staying safe" subtitle="When people are signed out, and who can be invited">
              <div className="space-y-5">
                <Select label="Sign people out after" value={String(form.sessionTimeoutMinutes)} onChange={(v) => setField('sessionTimeoutMinutes', Number(v))} options={SESSION_TIMEOUT_OPTIONS} allowEmpty={false} disabled={locked} />
                <Input label="Only invite people with these email endings" hint="Separate them with commas. Leave empty to allow any." placeholder="example.com, company.org" value={form.allowedEmailDomains} disabled={locked} onChange={(e) => setField('allowedEmailDomains', e.target.value)} />
              </div>
            </Card>
          </div>
          <SaveBar show={canManage && isDirty} saving={saving} onSave={save} onDiscard={resetForm} />
        </>
      )}
      {note}
    </Page>
  )
}
