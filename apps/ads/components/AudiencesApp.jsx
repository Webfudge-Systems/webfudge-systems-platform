'use client'

import { useMemo, useState } from 'react'
import { Button, EmptyState, Input, Modal, SelectField, TabsWithActions } from '@webfudge/ui'
import { Plus, Trash2, Users } from 'lucide-react'
import { planErrorDetails, UpgradePrompt, usePlanFeature } from '@webfudge/ui'
import { AccessNote, DataTable, Field, NameCell, Notice, Page, RowAction, StatusBadge, TestModeNotice } from './shared'
import { adsApi } from '../lib/api'
import { useLoad } from '../lib/useLoad'
import { useAdsRole } from '../lib/useAdsRole'
import { AUDIENCE_STATUS, AUDIENCE_TYPE, COUNTRIES } from '../lib/constants'
import { compact } from '../lib/format'

function AddAudience({ accounts, audiences, lookalikes, onDone, onCancel }) {
  const [f, setF] = useState({ accountId: accounts[0]?.id || '', name: '', type: 'saved', country: 'IN', ageMin: 18, ageMax: 55, interests: '', seed: '', ratio: '1' })
  const [err, setErr] = useState('')
  const [upgrade, setUpgrade] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const definition = () => (f.type === 'lookalike'
    ? { seedAudienceId: Number(f.seed), ratio: Number(f.ratio), countries: [f.country] }
    : { countries: [f.country], ageMin: Number(f.ageMin), ageMax: Number(f.ageMax), interests: f.interests.split(',').map((t) => t.trim()).filter(Boolean) })
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr(''); setUpgrade(null)
    try { await adsApi.audiences.create({ accountId: Number(f.accountId), name: f.name, type: f.type, definition: definition() }); onDone() } catch (x) {
      const plan = planErrorDetails(x)
      if (plan) setUpgrade(plan); else setErr(x.message)
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4" data-testid="audience-form">
      <div className="grid gap-4 md:grid-cols-2">
        <Input label="Name" required value={f.name} onChange={set('name')} placeholder="Metro cities, 25 to 44" />
        <Field label="Ad account"><SelectField value={f.accountId} onChange={set('accountId')} required>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</SelectField></Field>
        <Field label="Type">
          <SelectField value={f.type} onChange={set('type')}>
            <option value="saved">Saved (location, age, interests)</option>
            <option value="lookalike">Lookalike{lookalikes ? '' : ' (Business plan)'}</option>
          </SelectField>
        </Field>
        <Field label="Country"><SelectField value={f.country} onChange={set('country')}>{COUNTRIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</SelectField></Field>
      </div>
      {f.type === 'saved' ? (
        <div className="grid gap-4 md:grid-cols-3">
          <Input label="Age from" type="number" min="13" max="65" value={f.ageMin} onChange={set('ageMin')} />
          <Input label="Age to" type="number" min="13" max="65" value={f.ageMax} onChange={set('ageMax')} />
          <Input label="Interests (comma separated)" value={f.interests} onChange={set('interests')} placeholder="Online shopping, fitness" />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Copy this audience" hint="The lookalike finds people similar to the ones in it."><SelectField value={f.seed} onChange={set('seed')} required><option value="">Choose…</option>{audiences.filter((a) => a.type !== 'lookalike').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</SelectField></Field>
          <Field label="Size"><SelectField value={f.ratio} onChange={set('ratio')}><option value="1">1% (closest match)</option><option value="3">3%</option><option value="5">5%</option><option value="10">10% (widest)</option></SelectField></Field>
        </div>
      )}
      {upgrade && <UpgradePrompt {...upgrade} />}
      <Notice tone="error">{err}</Notice>
      <div className="flex gap-2"><Button type="submit" rounded="pill" disabled={busy}>Save audience</Button><Button type="button" variant="secondary" rounded="pill" onClick={onCancel}>Cancel</Button></div>
    </form>
  )
}

export default function AudiencesApp() {
  const { can } = useAdsRole()
  const list = useLoad(() => adsApi.audiences.list({ pageSize: 200 }).then((r) => r.data), [])
  const accounts = useLoad(() => adsApi.accounts.list().then((r) => r.data.filter((a) => a.status === 'connected')), [])
  const lookalikes = usePlanFeature('ads.lookalikes').allowed
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState('')
  const all = list.data || []
  const shown = useMemo(() => {
    const t = search.trim().toLowerCase()
    return all.filter((a) => (tab === 'all' || a.type === tab) && (!t || a.name.toLowerCase().includes(t)))
  }, [all, tab, search])
  const edit = can('audiences.edit')

  if (!can('audiences')) return <AccessNote title="Audiences">Your role cannot see audiences.</AccessNote>
  const remove = async (a) => {
    if (!window.confirm(`Delete ${a.name}?`)) return
    setErr('')
    try { await adsApi.audiences.remove(a.id); await list.reload() } catch (e) { setErr(e.message) }
  }
  const columns = [
    { key: 'name', title: 'Audience', render: (v, a) => <NameCell title={v} subtitle={a.account?.name} /> },
    { key: 'type', title: 'Type', render: (v) => AUDIENCE_TYPE[v] || v },
    { key: 'status', title: 'Status', render: (v) => <StatusBadge map={AUDIENCE_STATUS} status={v} /> },
    { key: 'size', title: 'Estimated size', render: (v) => (v ? compact(v) : '–') },
    { key: 'actions', title: '', render: (_, a) => (edit ? <div className="flex justify-end"><RowAction label={`Delete ${a.name}`} icon={Trash2} danger onClick={() => remove(a)} /></div> : null) },
  ]

  return (
    <Page
      breadcrumb={[{ label: 'Library' }, { label: 'Audiences' }]}
      title="Audiences"
      subtitle="Who your ads are shown to. Reuse them across campaigns."
      actions={edit ? <Button rounded="pill" onClick={() => setAdding(true)} disabled={!accounts.data?.length}><Plus className="mr-2 h-4 w-4" />New audience</Button> : null}
    >
      <TestModeNotice />
      {accounts.data && !accounts.data.length && <Notice>Connect an ad account first, then save audiences.</Notice>}
      <Notice tone="error">{err || list.error}</Notice>
      <TabsWithActions
        variant="pill"
        tabs={[['all', 'All'], ['saved', 'Saved'], ['custom_list', 'Customer lists'], ['website', 'Website visitors'], ['lookalike', 'Lookalikes']].map(([key, label]) => ({ key, label, badge: key === 'all' ? all.length : all.filter((a) => a.type === key).length }))}
        activeTab={tab} onTabChange={setTab} showSearch searchQuery={search} onSearchChange={setSearch} searchPlaceholder="Search audiences"
      />
      <DataTable columns={columns} rows={shown} loading={list.loading && !list.data} empty={<EmptyState icon={Users} title="No audiences here" description={all.length ? 'Try another tab or search.' : 'Save an audience to reuse it in campaigns.'} />} />
      <Modal isOpen={adding} onClose={() => setAdding(false)} title="New audience" size="lg">
        {adding ? <AddAudience accounts={accounts.data || []} audiences={all} lookalikes={lookalikes} onCancel={() => setAdding(false)} onDone={() => { setAdding(false); list.reload() }} /> : null}
      </Modal>
    </Page>
  )
}
