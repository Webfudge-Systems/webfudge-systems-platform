'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { CalendarOff } from 'lucide-react'
import { Button, Card, ConfirmModal, Input, MoreMenu, PageSkeleton, ReportTable, Select, useSaid } from '@webfudge/ui'
import { useHub } from '../../components/saas/HubShell'
import PlanModal from '../../components/saas/PlanModal'
import AiCreditsCard from '../../components/saas/AiCreditsCard'
import { appMeta, appStatus, PLAN_LABEL, TOP_UP_LABEL } from '../../components/saas/appStatus'
import { AppIcon, KpiRow, Notice, Page, Status } from '../../components/shared'
import { api, APP_META, appName, formatDate, formatINR, SUPPORT_EMAIL } from '../../lib/saas'

const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal']

const STATE_OPTIONS = STATES.map((name) => ({ value: name, label: name }))
const PAID_CYCLE = { annual: 'paid yearly', monthly: 'paid monthly' }
/** Fudge People is counted in employee records, every other app in users. */
const countedAs = (slug) => (slug === 'people' ? 'employees' : 'users')

function BillingDetails({ orgId, initial, onSaved }) {
  const [form, setForm] = useState({ legalName: '', gstin: '', email: '', addressLine1: '', addressLine2: '', city: '', state: '', pincode: '', ...(initial || {}) })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const field = (k) => ({ value: form[k] || '', onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })), error: errors[k] })

  const save = async (event) => {
    event.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      await api(`/api/billing/organizations/${orgId}/details`, { method: 'PUT', body: form })
      onSaved('Saved. New invoices will use these details.')
    } catch (e) {
      setErrors({ [e.field || 'form']: e.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Billing details" subtitle="Printed on your invoices. Add your GSTIN to claim input tax credit.">
      <form onSubmit={save} noValidate className="space-y-4">
        <Notice error={errors.form} />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Input label="Legal business name" {...field('legalName')} />
          <Input label="GSTIN (optional)" placeholder="27ABCDE1234F1Z5" maxLength={15} {...field('gstin')} />
          <Input label="Billing email" type="email" {...field('email')} />
          <Input label="Address" {...field('addressLine1')} />
          <Input label="Address line 2 (optional)" {...field('addressLine2')} />
          <Input label="City" {...field('city')} />
          <Select label="State" value={form.state || ''} onChange={(v) => setForm((f) => ({ ...f, state: v || '' }))} options={STATE_OPTIONS} placeholder="Choose a state" error={errors.state} />
          <Input label="PIN code" inputMode="numeric" maxLength={6} {...field('pincode')} />
        </div>
        <div className="flex justify-end"><Button type="submit" rounded="pill" loading={busy}>Save details</Button></div>
      </form>
    </Card>
  )
}

const PAYMENT_COLUMNS = [
  { key: 'date', label: 'Date', type: 'date', value: (p) => p.paidAt || p.createdAt },
  { key: 'app', label: 'App', value: (p) => appName(p.app, p.appName) },
  { key: 'plan', label: 'For', value: (p) => TOP_UP_LABEL[p.kind] || `${PLAN_LABEL[p.planCode]}, ${p.users} ${countedAs(p.app)}, ${PAID_CYCLE[p.billingCycle] || PAID_CYCLE.monthly}` },
  { key: 'invoiceNumber', label: 'Invoice', value: (p) => p.invoiceNumber || '' },
  { key: 'amountTotal', label: 'Amount', type: 'money', strong: true },
  { key: 'status', label: 'Status', value: (p) => (p.status === 'paid' ? 'Paid' : 'Failed'), render: (p) => <Status tone={p.status === 'paid' ? 'green' : 'red'}>{p.status === 'paid' ? 'Paid' : 'Failed'}</Status> },
]

function BillingContent() {
  const router = useRouter()
  const params = useSearchParams()
  const { currentOrg: org, reload: reloadHub, error: hubError } = useHub()
  const [summary, setSummary] = useState(null)
  const [catalog, setCatalog] = useState(null)
  const [error, setError] = useState('')
  const [note, say] = useSaid()
  const [cancelling, setCancelling] = useState(null)
  const [planFor, setPlanFor] = useState(null)
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    if (!org) return
    try {
      const [s, c] = await Promise.all([api(`/api/billing/organizations/${org.id}`), api('/api/saas/catalog', { auth: false })])
      setSummary(s)
      setCatalog(c)
    } catch (e) {
      setError(e.message)
    }
  }, [org])

  useEffect(() => {
    setSummary(null)
    load()
  }, [load])

  // /billing?app=crm opens the plan picker for that app (links from emails and banners).
  useEffect(() => {
    const wanted = params.get('app')
    if (!wanted || !summary?.isAdmin) return
    if (summary.subscriptions.some((s) => s.app.slug === wanted)) setPlanFor(wanted)
    router.replace('/billing')
  }, [params, summary, router])

  const refresh = async () => {
    await Promise.all([load(), reloadHub()])
  }

  const act = async (key, fn, message) => {
    setBusy(key)
    setError('')
    try {
      await fn()
      say(message)
      await refresh()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  const header = {
    title: 'Apps & billing',
    subtitle: summary ? `Plans, payments and invoices of ${summary.organization.name}` : 'Plans, payments and invoices',
    breadcrumb: [{ label: 'Apps & billing', href: '/billing' }],
  }

  if (!summary || !catalog) {
    const failed = error || hubError
    return <Page {...header}>{failed ? <Notice error={failed} /> : <PageSkeleton />}</Page>
  }

  const subsBySlug = Object.fromEntries(summary.subscriptions.map((s) => [s.app.slug, s]))
  /** What a plan of this app is counted by: employee records for People, workspace members for the rest. */
  const countFor = (slug) => (slug === 'people' ? summary.employeeCount ?? 0 : summary.memberCount)
  const isAdmin = summary.isAdmin
  const activeSubs = summary.subscriptions.filter((s) => s.access !== 'locked')
  const paidSubs = summary.subscriptions.filter((s) => s.status === 'active' && !['free', 'trial'].includes(s.planCode) && s.endsAt)
  const nextRenewal = [...paidSubs].sort((a, b) => new Date(a.endsAt) - new Date(b.endsAt))[0]
  const lastPaid = summary.history.find((p) => p.status === 'paid')
  const planApp = catalog.apps.find((a) => a.slug === planFor)

  const startTrial = (slug) => act(`trial-${slug}`, () => api(`/api/saas/organizations/${org.id}/trials`, { method: 'POST', body: { apps: [slug] } }), `Your ${appName(slug)} trial has started. You have ${catalog.trialDays} days free.`)
  const startFree = (slug) => act(`more-${slug}`, () => api(`/api/billing/organizations/${org.id}/free`, { method: 'POST', body: { app: slug } }), `${appName(slug)} is now on the Free plan.`)
  const setEnding = (sub, resume) => act(
    `more-${sub.app.slug}`,
    () => api(`/api/billing/organizations/${org.id}/cancel`, { method: 'POST', body: { app: sub.app.slug, resume } }),
    resume ? `${appName(sub.app.slug)} will carry on.` : `${appName(sub.app.slug)} will end on ${formatDate(sub.endsAt)}. You can change your mind before then.`
  )

  const appRow = (app) => {
    const sub = subsBySlug[app.slug]
    const soon = app.availability !== 'available'
    const status = sub ? appStatus({ ...sub, slug: app.slug }) : null
    const freePlan = app.plans.find((p) => p.code === 'free')
    const isPaid = sub && sub.status === 'active' && !['free', 'trial'].includes(sub.planCode) && sub.access === 'full'
    const canChooseFree = sub && freePlan && sub.planCode !== 'free' && (!isPaid || sub.cancelAtPeriodEnd) && countFor(app.slug) <= (freePlan.maxUsers || Infinity)
    return (
      <li key={app.slug} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
        <AppIcon src={APP_META[app.slug]?.icon} size={44} className={soon ? 'opacity-60' : ''} />
        <div className="min-w-[200px] flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
            {appName(app.slug, app.name)}
            {status ? <Status tone={status.tone}>{status.label}</Status> : soon ? <Status>Coming soon</Status> : null}
          </p>
          <p className="mt-0.5 text-[13px] text-ink-2">
            {sub ? [PLAN_LABEL[sub.planCode] || 'Plan', !['trial', 'free'].includes(sub.planCode) && PAID_CYCLE[sub.billingCycle], appMeta({ ...sub, slug: app.slug })].filter(Boolean).join(' · ') : app.tagline}
          </p>
        </div>
        {isAdmin && !soon ? (
          <div className="flex items-center gap-2">
            {sub
              ? <Button variant="secondary" rounded="pill" onClick={() => setPlanFor(app.slug)}>{isPaid ? `Change plan or ${countedAs(app.slug)}` : 'Choose a plan'}</Button>
              : <Button variant="secondary" rounded="pill" loading={busy === `trial-${app.slug}`} onClick={() => startTrial(app.slug)}>Try free for {catalog.trialDays} days</Button>}
            <MoreMenu
              label={`More for ${appName(app.slug, app.name)}`}
              loading={busy === `more-${app.slug}`}
              items={[
                canChooseFree && { label: 'Use the Free plan', onClick: () => startFree(app.slug) },
                isPaid && (sub.cancelAtPeriodEnd
                  ? { label: 'Keep this plan', onClick: () => setEnding(sub, true) }
                  : { label: 'Cancel plan', danger: true, onClick: () => setCancelling(sub) }),
              ]}
            />
          </div>
        ) : null}
      </li>
    )
  }

  return (
    <Page {...header}>
      <KpiRow items={[
        { title: 'Apps in use', value: activeSubs.length, subtitle: `${catalog.apps.filter((a) => a.availability === 'available').length} apps to choose from` },
        { title: 'Paid plans', value: paidSubs.length, subtitle: paidSubs.length ? 'Paid by this organization' : 'Trials and Free need no card' },
        { title: 'Next renewal', value: nextRenewal ? formatDate(nextRenewal.endsAt) : 'None', subtitle: nextRenewal ? appName(nextRenewal.app.slug, nextRenewal.app.name) : 'Nothing to renew' },
        { title: 'Last payment', value: lastPaid ? formatINR(lastPaid.amountTotal) : 'None', subtitle: lastPaid ? formatDate(lastPaid.paidAt || lastPaid.createdAt) : 'No payments yet' },
      ]} />

      {error ? <Notice error={error} /> : null}
      {!isAdmin ? <Notice>Only admins can change apps and plans. Ask one if you need something changed.</Notice> : null}
      {isAdmin && !summary.payments.enabled ? (
        <Notice>
          Online payment is not open yet. Trials and the Free plan work today. For a paid plan, write to{' '}
          <a className="font-semibold underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </Notice>
      ) : null}
      {isAdmin && summary.payments.testMode ? <Notice tone="warning">Razorpay is in test mode, so no real money is taken. Pay with Razorpay’s test cards or UPI IDs.</Notice> : null}

      <Card title="Apps" subtitle="Try an app, choose a plan, or change how many people it covers">
        <ul className="divide-y divide-line">{catalog.apps.map(appRow)}</ul>
      </Card>

      <AiCreditsCard orgId={org.id} />

      {isAdmin ? <BillingDetails orgId={org.id} initial={summary.organization.billingDetails} onSaved={(text) => { say(text); load() }} /> : null}
      {isAdmin ? (
        <ReportTable
          section={{ title: 'Payments', hint: 'Open a paid one to see its GST invoice', columns: PAYMENT_COLUMNS, rows: summary.history }}
          report={{ title: 'Fudge OS' }}
          empty="No payments yet."
          onRowClick={(p) => p.status === 'paid' && router.push(`/billing/invoices/${p.id}`)}
        />
      ) : null}

      <ConfirmModal
        isOpen={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        icon={CalendarOff}
        title={`Cancel ${appName(cancelling?.app.slug, '')}?`}
        text={`Your team can use it until ${formatDate(cancelling?.endsAt)}. You can change your mind before then.`}
        yes="Cancel plan"
        no="Keep plan"
        onYes={() => setEnding(cancelling, false)}
      />
      {planApp ? (
        <PlanModal
          key={planFor}
          open
          onClose={() => setPlanFor(null)}
          orgId={org.id}
          app={planApp}
          plans={planApp.plans || []}
          subscription={subsBySlug[planFor]}
          memberCount={countFor(planFor)}
          paymentsEnabled={summary.payments.enabled}
          onPaid={refresh}
        />
      ) : null}
      {note}
    </Page>
  )
}

export default function BillingPage() {
  return (
    <Suspense fallback={null}>
      <BillingContent />
    </Suspense>
  )
}
