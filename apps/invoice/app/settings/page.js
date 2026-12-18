'use client'

import { useEffect, useState } from 'react'
import { settingsApi } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { formatInvoiceNumber } from '../../lib/format'
import { Page, PageHeader, Card, Field, inputCls, Button, ErrorNote } from '../../components/ui'

const TEXT = [['businessName', 'Business name'], ['businessEmail', 'Email'], ['businessPhone', 'Phone'], ['gstin', 'GSTIN'], ['pan', 'PAN'], ['logoUrl', 'Logo URL']]

export default function SettingsPage() {
  const { data, error } = useApi(() => settingsApi.get(), [])
  const [s, setS] = useState(null)
  const [saveError, setSaveError] = useState(null)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  useEffect(() => { if (data?.data) setS(data.data) }, [data])
  const set = (k, v) => { setSaved(false); setS((x) => ({ ...x, [k]: v })) }

  async function save() {
    setSaving(true); setSaveError(null)
    try {
      const body = { ...s }
      for (const k of ['nextNumber', 'defaultDueDays', 'defaultTaxRate']) body[k] = Number(body[k] || 0)
      const r = await settingsApi.save(body); setS(r.data); setSaved(true)
    } catch (e) { setSaveError(e) } finally { setSaving(false) }
  }
  return (
    <Page>
      <PageHeader title="Settings" subtitle="Your business details and invoice defaults." actions={<Button onClick={save} disabled={!s || saving}>{saving ? 'Saving…' : 'Save settings'}</Button>} />
      <ErrorNote error={error || saveError} />
      {saved && <p role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {s && (
        <div className="space-y-5">
          <Card>
            <h2 className="mb-3 text-sm font-semibold">Business</h2>
            <div className="grid gap-3 md:grid-cols-2">
              {TEXT.map(([k, label]) => <Field key={k} label={label}><input className={inputCls} value={s[k] ?? ''} onChange={(e) => set(k, e.target.value)} /></Field>)}
              <div className="md:col-span-2"><Field label="Address"><textarea rows={3} className={inputCls} value={s.businessAddress ?? ''} onChange={(e) => set('businessAddress', e.target.value)} /></Field></div>
            </div>
          </Card>
          <Card>
            <h2 className="mb-3 text-sm font-semibold">Numbering and defaults</h2>
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="Number prefix" hint={`Next invoice: ${formatInvoiceNumber(s.numberPrefix, s.nextNumber)}`}><input className={inputCls} value={s.numberPrefix ?? ''} onChange={(e) => set('numberPrefix', e.target.value)} /></Field>
              <Field label="Next number"><input type="number" min="1" className={inputCls} value={s.nextNumber ?? 1} onChange={(e) => set('nextNumber', e.target.value)} /></Field>
              <Field label="Currency"><input className={inputCls} value={s.defaultCurrency ?? ''} onChange={(e) => set('defaultCurrency', e.target.value.toUpperCase())} /></Field>
              <Field label="Default tax label"><input className={inputCls} value={s.defaultTaxLabel ?? ''} onChange={(e) => set('defaultTaxLabel', e.target.value)} /></Field>
              <Field label="Default tax %"><input type="number" min="0" step="any" className={inputCls} value={s.defaultTaxRate ?? 0} onChange={(e) => set('defaultTaxRate', e.target.value)} /></Field>
              <Field label="Due in (days)"><input type="number" min="0" className={inputCls} value={s.defaultDueDays ?? 15} onChange={(e) => set('defaultDueDays', e.target.value)} /></Field>
              <div className="md:col-span-3 grid gap-3 md:grid-cols-2">
                <Field label="Default notes"><textarea rows={3} className={inputCls} value={s.defaultNotes ?? ''} onChange={(e) => set('defaultNotes', e.target.value)} /></Field>
                <Field label="Default terms"><textarea rows={3} className={inputCls} value={s.defaultTerms ?? ''} onChange={(e) => set('defaultTerms', e.target.value)} /></Field>
              </div>
            </div>
          </Card>
        </div>
      )}
    </Page>
  )
}
