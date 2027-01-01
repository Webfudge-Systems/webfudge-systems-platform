'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button, CURRENCIES, Checkbox, DEFAULT_ACCENT, DEFAULT_TEMPLATE, FileField, FormSectionCard, FormSkeleton, GST_RATES, Input, Select, TabsWithActions, TemplateGrid, Textarea, isGstin } from '@webfudge/ui'
import { Notice, Page, useSaid } from '../../components/shared'
import { uploadImage } from '../../lib/api'
import { billingService } from '../../lib/billing'
import { sampleDoc } from '../../lib/sample'
import { useApi } from '../../lib/useApi'

const TABS = [
  { key: 'business', label: 'Business details', keys: ['businessName', 'businessEmail', 'businessPhone', 'website', 'businessAddress', 'gstin', 'pan', 'logoUrl'] },
  { key: 'bank', label: 'Bank details', keys: ['bankName', 'accountName', 'accountNumber', 'ifsc', 'upiId'] },
  { key: 'design', label: 'Design', keys: ['pdfTemplate', 'pdfAccent'] },
  { key: 'numbers', label: 'Numbers and defaults', keys: ['numberPrefix', 'nextNumber', 'defaultDueDays', 'defaultCurrency', 'defaultTaxLabel', 'defaultTaxRate', 'defaultNotes', 'defaultTerms', 'showSignature'] },
]
const NUMBERS = { nextNumber: 1, defaultDueDays: 0, defaultTaxRate: 0 }
const CAPITALS = ['gstin', 'pan', 'ifsc']

function LogoField({ url, onChange, disabled }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const take = async (file) => {
    setBusy(true)
    setError('')
    try { onChange(await uploadImage(file)) } catch (e) { setError(e?.message || 'Could not upload the logo.') } finally { setBusy(false) }
  }
  return (
    <div className="flex flex-wrap items-center gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt="Your logo" className="h-16 max-w-[10rem] rounded-ctl border border-line bg-white object-contain p-2" /> : null}
      <div className="min-w-[16rem] flex-1">
        <FileField label="Logo" hint="PNG or JPG, up to 2 MB" accept="image/png,image/jpeg" maxBytes={2 * 1024 * 1024} onFile={take} onReject={setError} busy={busy} disabled={disabled} error={error} />
      </div>
      {url && !disabled ? <Button type="button" variant="ghost" size="sm" rounded="pill" onClick={() => onChange('')}>Remove logo</Button> : null}
    </div>
  )
}

function Settings() {
  const router = useRouter()
  const wanted = useSearchParams().get('tab')
  const tab = TABS.find((t) => t.key === wanted) || TABS[0]
  const { data } = useApi(() => billingService.settings(), [])
  const [s, setS] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, say] = useSaid()
  useEffect(() => { if (data) setS(data.data) }, [data])
  const canEdit = Boolean(data?.canEdit)
  const set = (k, v) => setS((x) => ({ ...x, [k]: v }))
  const bind = (k) => ({ value: s[k] ?? '', onChange: (e) => set(k, e.target.value), disabled: !canEdit })
  const doc = useMemo(() => (s && tab.key === 'design' ? sampleDoc(s) : null), [s, tab.key])

  const save = async (e) => {
    e.preventDefault()
    setError('')
    if (tab.key === 'business' && s.gstin?.trim() && !isGstin(s.gstin)) return setError('That GSTIN looks wrong. It has 15 characters, like 27ABCDE1234F1Z5.')
    // Only this tab's fields: the next number moves on its own while the page is open.
    const body = Object.fromEntries(tab.keys.filter((k) => s[k] !== undefined).map((k) => {
      if (k in NUMBERS) return [k, Math.max(NUMBERS[k], Number(s[k]) || 0)]
      return [k, typeof s[k] === 'string' ? (CAPITALS.includes(k) ? s[k].trim().toUpperCase() : s[k].trim()) : s[k]]
    }))
    setBusy(true)
    try {
      const saved = await billingService.saveSettings(body)
      setS((x) => ({ ...x, ...Object.fromEntries(tab.keys.map((k) => [k, saved[k] ?? body[k]])) }))
      say('Saved.')
    } catch (err) { setError(err?.message || 'Could not save. Please try again.') } finally { setBusy(false) }
    return undefined
  }

  const two = 'grid grid-cols-1 gap-4 md:grid-cols-2'
  return (
    <Page title="Settings" subtitle="What is printed on your invoices, and what new ones start with." breadcrumb={[{ label: 'Settings', href: '/settings' }]}>
      <TabsWithActions tabs={TABS.map(({ key, label }) => ({ key, label }))} activeTab={tab.key} onTabChange={(key) => { setError(''); router.replace(`/settings?tab=${key}`, { scroll: false }) }} />
      {data && !canEdit ? <Notice>Only an admin can change these settings.</Notice> : null}
      <Notice error={error} />
      {!s ? <FormSkeleton card fields={8} /> : (
        <form key={tab.key} onSubmit={save} className="space-y-6">
          {tab.key === 'business' ? (
            <FormSectionCard title="Business details" description="Printed at the top of every invoice and quote.">
              <div className="space-y-5">
                <LogoField url={s.logoUrl} onChange={(v) => set('logoUrl', v)} disabled={!canEdit} />
                <div className={two}>
                  <Input label="Business name" {...bind('businessName')} />
                  <Input label="Email" type="email" {...bind('businessEmail')} />
                  <Input label="Phone" {...bind('businessPhone')} />
                  <Input label="Website" placeholder="example.com" {...bind('website')} />
                  <Input label="GSTIN" {...bind('gstin')} />
                  <Input label="PAN" {...bind('pan')} />
                  <div className="md:col-span-2"><Textarea label="Address" rows={3} {...bind('businessAddress')} /></div>
                </div>
              </div>
            </FormSectionCard>
          ) : null}
          {tab.key === 'bank' ? (
            <FormSectionCard title="Bank details" description="Printed on invoices as “Pay to”, so customers know where to send the money. Leave it empty to print nothing.">
              <div className={two}>
                <Input label="Account name" {...bind('accountName')} />
                <Input label="Bank" {...bind('bankName')} />
                <Input label="Account number" inputMode="numeric" autoComplete="off" {...bind('accountNumber')} />
                <Input label="IFSC" autoComplete="off" {...bind('ifsc')} />
                <Input label="UPI ID" placeholder="name@bank" autoComplete="off" {...bind('upiId')} />
              </div>
            </FormSectionCard>
          ) : null}
          {tab.key === 'design' ? (
            <FormSectionCard title="Design" description="New invoices and quotes use this. You can still pick another one for a single document.">
              <div className={canEdit ? '' : 'pointer-events-none opacity-60'}>
                <TemplateGrid doc={doc} template={s.pdfTemplate || DEFAULT_TEMPLATE} accent={s.pdfAccent || DEFAULT_ACCENT} onChange={(p) => canEdit && setS((x) => ({ ...x, pdfTemplate: p.template, pdfAccent: p.accent }))} />
              </div>
            </FormSectionCard>
          ) : null}
          {tab.key === 'numbers' ? (
            <>
              <FormSectionCard title="Invoice numbers" description={`The next invoice is ${s.numberPrefix || ''}${String(s.nextNumber || 1).padStart(4, '0')}.`}>
                <div className={two}>
                  <Input label="Starts with" placeholder="INV-" {...bind('numberPrefix')} />
                  <Input label="Next number" type="number" min="1" {...bind('nextNumber')} />
                </div>
              </FormSectionCard>
              <FormSectionCard title="New invoices start with" description="You can change any of this on a single invoice.">
                <div className={two}>
                  <Input label="Days to pay" type="number" min="0" {...bind('defaultDueDays')} />
                  <Select label="Currency" value={s.defaultCurrency || 'INR'} onChange={(v) => set('defaultCurrency', v)} options={CURRENCIES} allowEmpty={false} disabled={!canEdit} menuPortal />
                  <Input label="Tax name" placeholder="GST" {...bind('defaultTaxLabel')} />
                  <Select label="Tax" value={Number(s.defaultTaxRate ?? 18)} onChange={(v) => set('defaultTaxRate', Number(v))} options={[...new Set([...GST_RATES, Number(s.defaultTaxRate ?? 18)])].sort((a, b) => a - b).map((r) => ({ value: r, label: r ? `${r}%` : 'No tax' }))} allowEmpty={false} disabled={!canEdit} menuPortal />
                  <Textarea label="Notes" rows={3} placeholder="Thank you for your business." {...bind('defaultNotes')} />
                  <Textarea label="Terms" rows={3} placeholder="Please pay within 15 days." {...bind('defaultTerms')} />
                  <Checkbox label="Leave room for a signature" checked={s.showSignature !== false} onChange={(v) => set('showSignature', v)} disabled={!canEdit} />
                </div>
              </FormSectionCard>
            </>
          ) : null}
          {canEdit ? <div className="flex justify-end"><Button type="submit" rounded="pill" loading={busy}>{tab.key === 'design' ? 'Use this design' : 'Save'}</Button></div> : null}
        </form>
      )}
      {note}
    </Page>
  )
}

export default function SettingsPage() {
  return <Suspense fallback={<Page title="Settings"><FormSkeleton card fields={8} /></Page>}><Settings /></Suspense>
}
