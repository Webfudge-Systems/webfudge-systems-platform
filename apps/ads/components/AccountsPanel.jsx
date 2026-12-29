'use client'

import { useState } from 'react'
import { Button, Card, EmptyState, SegmentedControl, SelectField } from '@webfudge/ui'
import { Plug, RefreshCw, Unplug } from 'lucide-react'
import AccountSetup from './AccountSetup'
import { AccessNote, DataTable, Field, NameCell, Notice, RowAction, StatusBadge } from './shared'
import { adsApi } from '../lib/api'
import { useLoad } from '../lib/useLoad'
import { useAdsRole } from '../lib/useAdsRole'
import { ACCOUNT_LINKS, ACCOUNT_STATUS } from '../lib/constants'
import { PLATFORM_LIST, platformOf } from '../lib/platforms'
import { longDate } from '../lib/format'
import { PlanLimitNotice, planErrorDetails, refreshSaasAccess, UpgradePrompt } from '@webfudge/ui'

const M = ACCOUNT_LINKS.meta
const G = ACCOUNT_LINKS.google
const GUIDE = {
  meta: {
    title: 'Get your Meta ad account ready',
    intro: 'Three quick things in Meta, then come back and connect.',
    steps: [
      { title: 'Have a Meta Business account', text: 'Ad accounts live inside a Meta Business portfolio. Create one if you do not have it yet.', links: [M.businessManager] },
      { title: 'Create an ad account and add a payment method', text: 'Meta bills you directly for ad spend. Fudge Ads never charges for ads or holds your money.', links: [M.adsManager, M.billing] },
      { title: 'Link your Facebook Page and Instagram account', text: 'Ads need a Page to run from. Add your Instagram account too if you want Instagram placements.' },
    ],
    leadsLabel: 'Leads from instant forms',
  },
  google: {
    title: 'Get your Google Ads account ready',
    intro: 'Three quick things in Google Ads, then come back and connect.',
    steps: [
      { title: 'Have a Google Ads account', text: 'Sign in with your business Google account, or create a Google Ads account if you do not have one yet.', links: [G.signUp] },
      { title: 'Add a payment method', text: 'Google bills you directly for ad spend. Fudge Ads never charges for ads or holds your money.', links: [G.billing] },
      { title: 'Find your customer ID', text: 'It is the 10-digit number at the top right of Google Ads. If you use a manager account, connect the client account you advertise from.', links: [G.manager] },
    ],
    leadsLabel: 'Leads from lead forms',
  },
}

/** Connected ad accounts + the account-first guide to connect another. Used on /accounts and in Settings. */
export default function AccountsPanel() {
  const { can } = useAdsRole()
  const list = useLoad(() => adsApi.accounts.list().then((r) => r.data), [])
  const [platform, setPlatform] = useState('meta')
  const [choice, setChoice] = useState([])
  const [pick, setPick] = useState('')
  const [autoPush, setAutoPush] = useState(true)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [upgrade, setUpgrade] = useState(null)
  const [ok, setOk] = useState('')
  const rows = (list.data || []).filter((a) => a.status !== 'disconnected')

  if (!can('overview')) return <AccessNote title="Ad accounts">Ask an admin for access.</AccessNote>
  const admin = can('accounts')
  const guide = GUIDE[platform]

  async function discover() {
    setErr('')
    try {
      const r = (await adsApi.accounts.discover(platform)).data
      setChoice(r.accounts)
      setPick(r.accounts.find((a) => !a.connected)?.externalId || '')
    } catch (e) { setErr(e.message) }
  }
  async function connect() {
    setBusy('connect'); setErr(''); setUpgrade(null); setOk('')
    try {
      await adsApi.accounts.connect({ provider: platform, externalId: pick, autoPushLeads: autoPush })
      setOk('Connected. We loaded your campaigns and the last 60 days of numbers.')
      setChoice([])
      refreshSaasAccess()
      await list.reload()
    } catch (e) {
      const plan = planErrorDetails(e)
      if (plan) setUpgrade(plan); else setErr(e.message)
    } finally { setBusy('') }
  }
  async function sync(a) {
    setBusy(`sync${a.id}`); setErr(''); setOk('')
    try { const r = (await adsApi.accounts.sync(a.id)).data; setOk(`${a.name} is up to date. ${r.leads.created} new lead${r.leads.created === 1 ? '' : 's'}.`); await list.reload() } catch (e) { setErr(e.message) } finally { setBusy('') }
  }
  async function disconnect(a) {
    if (!window.confirm(`Disconnect ${a.name}? Its live campaigns are paused here. Your history is kept.`)) return
    setBusy(`d${a.id}`); setErr('')
    try { await adsApi.accounts.disconnect(a.id); refreshSaasAccess(); await list.reload() } catch (e) { setErr(e.message) } finally { setBusy('') }
  }
  async function toggle(a) {
    try { await adsApi.accounts.update(a.id, { autoPushLeads: !a.autoPushLeads }); await list.reload() } catch (e) { setErr(e.message) }
  }

  const columns = [
    { key: 'name', title: 'Ad account', render: (v, a) => <NameCell title={v} subtitle={`${platformOf(a.provider).brand} · ${a.externalId} · ${a.currency}`} /> },
    { key: 'status', title: 'Status', render: (v, a) => <div className="flex items-center gap-2"><StatusBadge map={ACCOUNT_STATUS} status={v} />{a.testMode ? <StatusBadge map={{ test: ['Test mode', 'warning'] }} status="test" /> : null}</div> },
    { key: 'lastSyncedAt', title: 'Last synced', render: (v) => <span className="text-ink-2">{longDate(v)}</span> },
    { key: 'autoPushLeads', title: 'Leads to Grow', render: (v, a) => (admin ? <Button variant="secondary" size="sm" rounded="pill" onClick={(e) => { e.stopPropagation(); toggle(a) }}>{v ? 'Automatic' : 'Manual'}</Button> : <span className="text-ink-2">{v ? 'Automatic' : 'Manual'}</span>) },
    { key: 'actions', title: '', render: (_, a) => (admin ? <div className="flex justify-end gap-1"><RowAction label={`Sync ${a.name}`} icon={RefreshCw} disabled={busy === `sync${a.id}`} onClick={() => sync(a)} /><RowAction label={`Disconnect ${a.name}`} icon={Unplug} danger onClick={() => disconnect(a)} /></div> : null) },
  ]

  return (
    <div className="space-y-6">
      <Notice tone="error">{err}</Notice>
      <Notice tone="success">{ok}</Notice>
      {upgrade && <UpgradePrompt {...upgrade} />}
      <PlanLimitNotice app="ads" limit="adAccounts" />
      <DataTable
        columns={columns}
        rows={rows}
        loading={list.loading && !list.data}
        empty={<EmptyState icon={Plug} title="No ad account connected" description="Connect one to see campaigns and results here." />}
      />
      {admin ? (
        <Card title="Connect an ad account" subtitle="Pick the platform, then follow the steps.">
          <div className="mb-5 max-w-xs">
            <SegmentedControl aria-label="Ad platform" value={platform} onChange={(v) => { setPlatform(v); setChoice([]); setPick('') }} options={PLATFORM_LIST} />
          </div>
          <AccountSetup key={platform} title={guide.title} intro={guide.intro} steps={guide.steps} defaultReady={rows.length > 0}>
            {choice.length === 0 ? (
              <div className="space-y-3">
                <p className="text-sm text-ink-2">Test mode is on, so we will show two sample ad accounts instead of calling {platformOf(platform).brand}. Nothing is spent.</p>
                <Button rounded="pill" onClick={discover}>Find my ad accounts</Button>
              </div>
            ) : (
              <div className="grid max-w-xl gap-4">
                <Field label="Ad account">
                  <SelectField value={pick} onChange={(e) => setPick(e.target.value)}>
                    {choice.map((a) => <option key={a.externalId} value={a.externalId} disabled={a.connected}>{a.name}{a.connected ? ' (already connected)' : ''}</option>)}
                  </SelectField>
                </Field>
                <Field label={guide.leadsLabel} hint="Automatic sends new leads to Grow as they arrive. You can change this later.">
                  <SelectField value={autoPush ? 'auto' : 'manual'} onChange={(e) => setAutoPush(e.target.value === 'auto')}>
                    <option value="auto">Send to Grow automatically</option>
                    <option value="manual">I will send them myself</option>
                  </SelectField>
                </Field>
                <div><Button loading={busy === 'connect'} rounded="pill" disabled={!pick || busy === 'connect'} onClick={connect}>{busy === 'connect' ? 'Connecting…' : 'Connect ad account'}</Button></div>
              </div>
            )}
          </AccountSetup>
        </Card>
      ) : (
        <Notice>Only an admin can connect or disconnect ad accounts.</Notice>
      )}
    </div>
  )
}
