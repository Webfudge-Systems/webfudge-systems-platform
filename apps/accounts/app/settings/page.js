'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Mail, Phone } from 'lucide-react'
import { Card, FormSkeleton, Input, Select, useSaid } from '@webfudge/ui'
import { Notice, Page, SaveBar } from '../../components/shared'
import { OrgBadge } from '../../components/saas/HubShell'
import { organizationService } from '../../lib/api'
import {
  COMPANY_SIZE_OPTIONS,
  EMPTY_ORGANIZATION_FORM,
  formsEqual,
  INDUSTRY_OPTIONS,
  organizationToForm,
  validateOrganizationForm,
} from '../../lib/organizationSettings'

export default function SettingsPage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [note, say] = useSaid()
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [canEdit, setCanEdit] = useState(false)
  const [currentRole, setCurrentRole] = useState('')
  const [form, setForm] = useState({ ...EMPTY_ORGANIZATION_FORM })
  const [savedForm, setSavedForm] = useState({ ...EMPTY_ORGANIZATION_FORM })

  const isDirty = useMemo(() => !formsEqual(form, savedForm), [form, savedForm])

  const loadOrganization = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await organizationService.getCurrent()
      const org = response?.data ?? response
      if (!org) {
        setError('Organization not found for this workspace.')
        return
      }
      const nextForm = organizationToForm(org)
      setForm(nextForm)
      setSavedForm(nextForm)
      setCanEdit(Boolean(org.canEditOrganizationSettings))
      setCurrentRole(org.currentRole || org.currentRoleCode || '')
    } catch (e) {
      setError(e?.message || 'Unable to load organization settings')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadOrganization()
  }, [loadOrganization])

  const setField = (key, value) => {
    setError('')
    setFieldErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const save = async () => {
    const validation = validateOrganizationForm(form)
    if (Object.keys(validation).length > 0) {
      setFieldErrors(validation)
      setError('Fix the highlighted fields before saving.')
      return
    }

    try {
      setSaving(true)
        setError('')
      setFieldErrors({})
      const response = await organizationService.updateSettings(form)
      const updated = response?.data ?? response
      const nextForm = organizationToForm(updated?.id ? updated : form)
      setForm(nextForm)
      setSavedForm(nextForm)
      say('Organization details are saved.')
    } catch (e) {
      setError(e?.message || 'Unable to save organization settings')
    } finally {
      setSaving(false)
    }
  }

  const resetForm = () => {
    setForm(savedForm)
    setFieldErrors({})
    setError('')
  }

  const field = (key) => ({ value: form[key], onChange: (e) => setField(key, e.target.value), error: fieldErrors[key], disabled: !canEdit || saving })
  const choice = (key) => ({ value: form[key], onChange: (v) => setField(key, v), error: fieldErrors[key], disabled: !canEdit || saving })

  return (
    <Page title="Organization" subtitle="Your company details, the same in every app" breadcrumb={[{ label: 'Organization', href: '/settings' }]}>
      {error ? <Notice error={error} /> : null}
      {loading ? <FormSkeleton card /> : (
        <>
          {!canEdit ? <Notice>You can look but not change these. Your role is {currentRole || 'Member'}; ask an admin to update them.</Notice> : null}
          <Card title="Company" subtitle="The name shows in the sidebar, on invitations and on invoices">
            <div className="space-y-5">
              <div className="flex items-end gap-4">
                <OrgBadge org={form} size="lg" />
                <Input label="Organization name" required placeholder="Your company or team name" {...field('name')} />
              </div>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <Select label="Industry" placeholder="Choose an industry" options={INDUSTRY_OPTIONS} {...choice('industry')} />
                <Select label="Company size" placeholder="Choose a size" options={COMPANY_SIZE_OPTIONS} {...choice('size')} />
              </div>
            </div>
          </Card>
          <Card title="Contact" subtitle="How customers and teammates can reach you">
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              <Input label="Company email" type="email" icon={Mail} placeholder="hello@company.com" {...field('companyEmail')} />
              <Input label="Company phone" type="tel" icon={Phone} placeholder="+91 98765 43210" {...field('companyPhone')} />
              <Input label="Website" type="url" placeholder="https://company.com" {...field('website')} />
            </div>
          </Card>
          <SaveBar show={canEdit && isDirty} saving={saving} onSave={save} onDiscard={resetForm} />
        </>
      )}
      {note}
    </Page>
  )
}
