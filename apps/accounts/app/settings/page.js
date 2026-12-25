'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, Globe, Mail, Phone } from 'lucide-react'
import { Button, Card, Input, LoadingSpinner, Select } from '@webfudge/ui'
import AccountsPageHeader from '../../components/AccountsPageHeader'
import { organizationService } from '../../lib/api'
import {
  COMPANY_SIZE_OPTIONS,
  EMPTY_ORGANIZATION_FORM,
  formsEqual,
  INDUSTRY_OPTIONS,
  organizationToForm,
  validateOrganizationForm,
} from '../../lib/organizationSettings'

function StatusBanner({ variant, children }) {
  const styles =
    variant === 'success'
      ? 'border-sage bg-sage text-sage-ink'
      : variant === 'warning'
        ? 'border-sand-soft bg-sand-soft text-sand-ink'
        : 'border-rose-soft bg-rose-soft text-rose-ink'

  const Icon = variant === 'success' ? CheckCircle2 : AlertCircle

  return (
    <div className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${styles}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  )
}

export default function SettingsPage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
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
    setMessage('')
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
    setMessage('')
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
      setMessage('')
      setError('')
      setFieldErrors({})
      const response = await organizationService.updateSettings(form)
      const updated = response?.data ?? response
      const nextForm = organizationToForm(updated?.id ? updated : form)
      setForm(nextForm)
      setSavedForm(nextForm)
      setMessage('Organization settings saved successfully.')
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
    setMessage('')
  }

  const orgInitials =
    (form.name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('') || 'WS'
  const fieldset = 'm-0 min-w-0 space-y-5 border-0 p-0 disabled:opacity-90'

  return (
    <div className="min-h-full space-y-6 p-4 pb-28 md:p-6 md:pb-28">
      <AccountsPageHeader
        title="Organization"
        subtitle="Your company details, shown across every Webfudge app."
        breadcrumb={[{ label: 'Organization', href: '/settings' }]}
        showSearch
      />

      {loading ? (
        <div className="flex min-h-[200px] items-center justify-center rounded-card bg-white py-16">
          <LoadingSpinner size="lg" message="Loading organization..." />
        </div>
      ) : (
        <>
          {!canEdit ? (
            <StatusBanner variant="warning">
              <p className="font-medium">View-only access</p>
              <p className="mt-1 text-sand-ink/90">
                Your role ({currentRole || 'Member'}) cannot change these details. Ask an organization Admin to update them.
              </p>
            </StatusBanner>
          ) : null}
          {error ? <StatusBanner variant="error">{error}</StatusBanner> : null}
          {message ? <StatusBanner variant="success">{message}</StatusBanner> : null}

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <div className="space-y-6 xl:col-span-2">
              <Card glass>
                <fieldset disabled={!canEdit || saving} className={fieldset}>
                  <div className="flex items-start gap-4">
                    <span
                      aria-hidden
                      className="grid h-16 w-16 shrink-0 place-items-center rounded-card bg-accent-soft text-xl font-semibold text-accent"
                    >
                      {orgInitials}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Input
                        label="Organization name"
                        required
                        value={form.name}
                        onChange={(e) => setField('name', e.target.value)}
                        error={fieldErrors.name}
                        placeholder="Your company or team name"
                      />
                      <p className="mt-1.5 text-xs text-ink-3">Shown in the sidebar, invitations and invoices.</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <Select
                      label="Industry"
                      value={form.industry}
                      onChange={(v) => setField('industry', v)}
                      placeholder="Select industry"
                      options={INDUSTRY_OPTIONS}
                      error={fieldErrors.industry}
                    />
                    <Select
                      label="Company size"
                      value={form.size}
                      onChange={(v) => setField('size', v)}
                      placeholder="Select size"
                      options={COMPANY_SIZE_OPTIONS}
                      error={fieldErrors.size}
                    />
                  </div>
                </fieldset>
              </Card>

              <Card glass title="Contact details" subtitle="How customers and teammates can reach your company.">
                <fieldset disabled={!canEdit || saving} className={fieldset}>
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <Input
                      label="Company email"
                      type="email"
                      icon={Mail}
                      value={form.companyEmail}
                      onChange={(e) => setField('companyEmail', e.target.value)}
                      error={fieldErrors.companyEmail}
                      placeholder="hello@company.com"
                    />
                    <Input
                      label="Company phone"
                      type="tel"
                      icon={Phone}
                      value={form.companyPhone}
                      onChange={(e) => setField('companyPhone', e.target.value)}
                      error={fieldErrors.companyPhone}
                      placeholder="+1 555 000 0000"
                    />
                  </div>
                  <Input
                    label="Website"
                    type="url"
                    icon={Globe}
                    value={form.website}
                    onChange={(e) => setField('website', e.target.value)}
                    error={fieldErrors.website}
                    placeholder="https://company.com"
                  />
                </fieldset>
              </Card>
            </div>

            <aside className="space-y-6 xl:sticky xl:top-4 xl:self-start">
              <Card glass title="Your access" subtitle="Your role in this organization.">
                <dl className="divide-y divide-line text-sm">
                  <div className="flex items-center justify-between gap-3 pb-3">
                    <dt className="text-ink-2">Role</dt>
                    <dd className="font-semibold capitalize text-ink">{currentRole || '—'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 pt-3">
                    <dt className="text-ink-2">Editing</dt>
                    <dd>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          canEdit ? 'bg-sage text-sage-ink' : 'bg-sand-soft text-sand-ink'
                        }`}
                      >
                        {canEdit ? 'Allowed' : 'View only'}
                      </span>
                    </dd>
                  </div>
                </dl>
                <p className="mt-4 text-xs leading-relaxed text-ink-3">
                  Admins, owners and users with manage access to CRM or Projects settings can edit these details.
                </p>
              </Card>
            </aside>
          </div>

          {canEdit && (isDirty || saving) ? (
            <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-white px-5 py-3 shadow-card">
              <p className="text-sm text-ink-2">You have unsaved changes.</p>
              <div className="flex items-center gap-2">
                <Button variant="secondary" rounded="pill" onClick={resetForm} disabled={saving}>
                  Discard
                </Button>
                <Button variant="primary" rounded="pill" onClick={save} disabled={saving}>
                  {saving ? 'Saving…' : 'Save changes'}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
