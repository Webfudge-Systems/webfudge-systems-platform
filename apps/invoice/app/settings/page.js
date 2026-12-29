'use client'

import { useEffect, useState } from 'react'
import { Button, FormSectionCard, Input, Textarea } from '@webfudge/ui'
import { settingsApi } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { formatInvoiceNumber } from '../../lib/format'
import { Loading, Notice, Page } from '../../components/shared'

const TEXT = [['businessName', 'Business name'], ['businessEmail', 'Email'], ['businessPhone', 'Phone'], ['gstin', 'GSTIN'], ['pan', 'PAN'], ['logoUrl', 'Logo URL']]

export default function SettingsPage() {
  const { data, error } = useApi(() => settingsApi.get(), [])
  const [s, setS] = useState(null)
  const [saveError, setSaveError] = useState(null)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  useEffect(() => { if (data?.data) setS(data.data) }, [data])
  const set = (k, v) => { setSaved(false); setS((x) => ({ ...x, [k]: v })) }
  const bind = (k) => ({ value: s?.[k] ?? '', onChange: (e) => set(k, e.target.value) })

  async function save() {
    setSaving(true); setSaveError(null)
    try {
      const body = { ...s }
      for (const k of ['nextNumber', 'defaultDueDays', 'defaultTaxRate']) body[k] = Number(body[k] || 0)
      const r = await settingsApi.save(body); setS(r.data); setSaved(true)
    } catch (e) { setSaveError(e) } finally { setSaving(false) }
  }
  return (
    <Page
      title="Settings"
      subtitle="Your business details and invoice defaults."
      actions={<Button loading={saving} rounded="pill" onClick={save} disabled={!s || saving}>{saving ? 'Saving…' : 'Save settings'}</Button>}
    >
      <Notice error={error || saveError} />
      <Notice tone="success">{saved ? 'Saved.' : null}</Notice>
      {!s && !error && <Loading />}
      {s && (
        <>
          <FormSectionCard title="Business" description="Shown on every invoice you send.">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {TEXT.map(([k, label]) => <Input key={k} label={label} {...bind(k)} />)}
              <div className="md:col-span-2"><Textarea label="Address" rows={3} {...bind('businessAddress')} /></div>
            </div>
          </FormSectionCard>
          <FormSectionCard title="Numbering and defaults" description="Applied to every new invoice. You can change them per invoice.">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <Input label="Number prefix" {...bind('numberPrefix')} />
                <p className="mt-1 text-xs text-ink-2">Next invoice: {formatInvoiceNumber(s.numberPrefix, s.nextNumber)}</p>
              </div>
              <Input label="Next number" type="number" min="1" value={s.nextNumber ?? 1} onChange={(e) => set('nextNumber', e.target.value)} />
              <Input label="Currency" value={s.defaultCurrency ?? ''} onChange={(e) => set('defaultCurrency', e.target.value.toUpperCase())} />
              <Input label="Default tax label" {...bind('defaultTaxLabel')} />
              <Input label="Default tax %" type="number" min="0" step="any" value={s.defaultTaxRate ?? 0} onChange={(e) => set('defaultTaxRate', e.target.value)} />
              <Input label="Due in (days)" type="number" min="0" value={s.defaultDueDays ?? 15} onChange={(e) => set('defaultDueDays', e.target.value)} />
              <div className="grid grid-cols-1 gap-4 md:col-span-3 md:grid-cols-2">
                <Textarea label="Default notes" rows={3} {...bind('defaultNotes')} />
                <Textarea label="Default terms" rows={3} {...bind('defaultTerms')} />
              </div>
            </div>
          </FormSectionCard>
        </>
      )}
    </Page>
  )
}
