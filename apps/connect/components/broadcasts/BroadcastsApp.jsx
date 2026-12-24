'use client'

import { Button, EmptyState, Input, KPICard, Modal, SelectField, TabsWithActions, Textarea } from '@webfudge/ui'
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Trash2 } from 'lucide-react'
import { AccessNote, DataTable, KpiRow, NameCell, Notice, Page, RowAction, StatusBadge } from '../shared'
import { broadcastsApi, inboxApi } from '../../lib/api'
import { connectCan } from '../../lib/roles'
import { useConnectRole } from '../../lib/useConnectRole'
import { STATUS_LABEL, SKIP_LABEL, FIELDS, parseCsv } from '../../lib/broadcasts'

const Field = ({ label, children, hint }) => (
  <label className="block">
    <span className="mb-1.5 block text-xs font-medium text-ink-2">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-ink-2">{hint}</span>}
  </label>
)
const SOURCES = ['OTHER', 'WEBSITE', 'REFERRAL', 'WHATSAPP', 'INSTAGRAM', 'MESSENGER', 'ADS', 'EVENT']

export const BROADCAST_STATUS = Object.fromEntries(
  Object.entries(STATUS_LABEL).map(([k, l]) => [k, [l, { sending: 'success', scheduled: 'info', paused: 'warning', cancelled: 'danger' }[k] || 'default']])
)

function Composer({ channels, onCreated, onCancel }) {
  const [f, setF] = useState({ name: '', channelId: channels[0]?.id || '', audienceType: 'filter', source: '', city: '', search: '', savedViewId: '', csvText: '', templateId: '', templateName: '', category: 'marketing', language: 'en', vars: [], throttle: 60, when: 'now', scheduledAt: '' })
  const [views, setViews] = useState([])
  const [pv, setPv] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  useEffect(() => { broadcastsApi.savedViews().then((r) => setViews(r.data || [])).catch(() => {}) }, [])

  const rows = f.audienceType === 'csv' ? parseCsv(f.csvText) : []
  const csvCols = rows[0] ? Object.keys(rows[0]) : []
  const audience = () => {
    if (f.audienceType === 'saved_view') return { type: 'saved_view', savedViewId: Number(f.savedViewId) }
    if (f.audienceType === 'csv') return { type: 'csv', rows }
    return { type: 'filter', filter: { ...(f.source ? { source: f.source } : {}), ...(f.city ? { city: f.city } : {}), ...(f.search ? { search: f.search } : {}) } }
  }
  const message = () => ({ type: 'template', template: { id: f.templateId.trim(), name: f.templateName.trim() || undefined, language: f.language, category: f.category }, variables: f.vars.filter((v) => v.value) })

  async function preview() {
    setBusy(true); setErr(''); setPv(null)
    try { setPv((await broadcastsApi.preview({ channelId: Number(f.channelId), audience: audience(), message: message().template.id ? message() : undefined })).data) } catch (x) { setErr(x?.message || 'Could not preview the audience.') } finally { setBusy(false) }
  }
  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    try {
      const created = (await broadcastsApi.create({ name: f.name, channelId: Number(f.channelId), audience: audience(), message: message(), throttlePerMinute: Number(f.throttle) })).data
      if (f.when === 'later') await broadcastsApi.schedule(created.id, new Date(f.scheduledAt).toISOString())
      else if (f.when === 'now') await broadcastsApi.send(created.id)
      onCreated(created.id)
    } catch (x) { setErr(x?.message || 'Could not create the broadcast.') } finally { setBusy(false) }
  }
  const addVar = () => setF({ ...f, vars: [...f.vars, { source: 'field', value: 'firstName' }] })
  const setVar = (i, patch) => setF({ ...f, vars: f.vars.map((v, j) => (j === i ? { ...v, ...patch } : v)) })

  return (
    <form onSubmit={submit} className="space-y-5" data-testid="broadcast-composer">
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Name"><Input required value={f.name} onChange={set('name')} placeholder="Diwali offer" /></Field>
        <Field label="WhatsApp number">
          <SelectField value={f.channelId} onChange={set('channelId')} required>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
        </Field>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Audience</legend>
        <SelectField value={f.audienceType} onChange={set('audienceType')} aria-label="Audience type">
          <option value="filter">Grow contacts (filter)</option>
          <option value="saved_view" disabled={!views.length}>Saved view{views.length ? '' : ' (none saved)'}</option>
          <option value="csv">Upload CSV</option>
        </SelectField>
        {f.audienceType === 'filter' && (
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="Source"><SelectField value={f.source} onChange={set('source')}><option value="">Any</option>{SOURCES.map((s) => <option key={s}>{s}</option>)}</SelectField></Field>
            <Field label="City"><Input value={f.city} onChange={set('city')} /></Field>
            <Field label="Search name / phone / email"><Input value={f.search} onChange={set('search')} /></Field>
          </div>
        )}
        {f.audienceType === 'saved_view' && (
          <Field label="Saved view" hint="Only the simple field filters of a view are used (status, source, city, state, country, assigned to).">
            <SelectField value={f.savedViewId} onChange={set('savedViewId')} required><option value="">Choose…</option>{views.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</SelectField>
          </Field>
        )}
        {f.audienceType === 'csv' && (
          <Field label="CSV (header row, a phone column)" hint={rows.length ? `${rows.length} rows, columns: ${csvCols.join(', ')}` : 'Paste or upload. Contacts are added to Grow. Marketing messages still go only to contacts who opted in.'}>
            <Textarea className="h-28 font-mono" value={f.csvText} onChange={set('csvText')} placeholder={'phone,name\n9876543210,Asha'} />
            <input type="file" accept=".csv,text/csv" className="mt-2 text-sm" onChange={async (e) => { const t = await e.target.files?.[0]?.text(); if (t) setF({ ...f, csvText: t }) }} />
          </Field>
        )}
        <div className="flex items-center gap-3">
          <Button type="button" variant="secondary" rounded="pill" disabled={busy} onClick={preview}>Preview audience</Button>
          {pv && (
            <p className="text-sm" data-testid="audience-preview">
              <b>{pv.eligible}</b> of {pv.total} will receive it.{' '}
              {Object.entries(pv.skipped).map(([k, n]) => `${n} ${(SKIP_LABEL[k] || k).toLowerCase()}`).join(', ')}
              {!pv.consentChecked && ' Opt-in is checked when sending.'}
            </p>
          )}
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Message</legend>
        <p className="text-xs text-ink-2">Broadcasts use an approved WhatsApp template. Enter the approved template id from Gupshup.</p>
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="Template id"><Input required value={f.templateId} onChange={set('templateId')} /></Field>
          <Field label="Template name"><Input value={f.templateName} onChange={set('templateName')} /></Field>
          <Field label="Language"><Input value={f.language} onChange={set('language')} /></Field>
          <Field label="Category"><SelectField value={f.category} onChange={set('category')}><option>marketing</option><option>utility</option></SelectField></Field>
        </div>
        <div className="space-y-2">
          {f.vars.map((v, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-12 text-sm text-ink-2">{`{{${i + 1}}}`}</span>
              <SelectField containerClassName="max-w-[11rem]" value={v.source} onChange={(e) => setVar(i, { source: e.target.value, value: e.target.value === 'field' ? 'firstName' : '' })}>
                <option value="field">Contact field</option><option value="static">Fixed text</option>{csvCols.length > 0 && <option value="csv">CSV column</option>}
              </SelectField>
              {v.source === 'field' ? (
                <SelectField value={v.value} onChange={(e) => setVar(i, { value: e.target.value })}>{FIELDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</SelectField>
              ) : v.source === 'csv' ? (
                <SelectField value={v.value} onChange={(e) => setVar(i, { value: e.target.value })}><option value="">Choose…</option>{csvCols.map((c) => <option key={c}>{c}</option>)}</SelectField>
              ) : (
                <Input value={v.value} onChange={(e) => setVar(i, { value: e.target.value })} />
              )}
              <Button type="button" variant="secondary" rounded="pill" onClick={() => setF({ ...f, vars: f.vars.filter((_, j) => j !== i) })} aria-label={`Remove variable ${i + 1}`}>Remove</Button>
            </div>
          ))}
          <Button type="button" variant="secondary" rounded="pill" onClick={addVar}>Add variable</Button>
        </div>
      </fieldset>

      <fieldset className="grid gap-3 md:grid-cols-3">
        <Field label="When">
          <SelectField value={f.when} onChange={set('when')}><option value="now">Send now</option><option value="later">Schedule</option><option value="draft">Save as draft</option></SelectField>
        </Field>
        {f.when === 'later' && <Field label="Send at"><Input type="datetime-local" required value={f.scheduledAt} onChange={set('scheduledAt')} /></Field>}
        <Field label="Messages per minute" hint="Keep within your number's messaging tier."><Input type="number" min="1" max="1000" value={f.throttle} onChange={set('throttle')} /></Field>
      </fieldset>

      <Notice tone="error">{err}</Notice>
      <div className="flex gap-2">
        <Button type="submit" rounded="pill" disabled={busy}>{f.when === 'now' ? 'Send broadcast' : f.when === 'later' ? 'Schedule broadcast' : 'Save draft'}</Button>
        <Button type="button" variant="secondary" rounded="pill" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}

export default function BroadcastsApp() {
  const router = useRouter()
  const { role } = useConnectRole()
  const [rows, setRows] = useState(null)
  const [channels, setChannels] = useState([])
  const [composing, setComposing] = useState(false)
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  const [err, setErr] = useState('')
  const load = useCallback(() => broadcastsApi.list().then((r) => setRows(r.data || [])).catch((x) => setErr(x?.message || 'Could not load broadcasts.')), [])
  useEffect(() => { load(); inboxApi.channels().then((r) => setChannels((r.data || []).filter((c) => c.type === 'whatsapp'))).catch(() => {}) }, [load])

  if (role && !connectCan(role, 'campaigns')) return <AccessNote title="Broadcasts">Broadcasts need manager access.</AccessNote>

  const all = rows || []
  const count = (k) => all.filter((b) => b.status === k).length
  const term = search.trim().toLowerCase()
  const shown = all.filter((b) => (tab === 'all' || b.status === tab) && (!term || b.name.toLowerCase().includes(term)))
  const when = (b) => (b.scheduledAt || b.startedAt ? new Date(b.scheduledAt || b.startedAt).toLocaleString() : '–')
  const remove = (b) => window.confirm(`Delete ${b.name}?`) && broadcastsApi.remove(b.id).then(load).catch((x) => setErr(x?.message || 'Could not delete.'))
  const columns = [
    { key: 'name', title: 'Broadcast', render: (v, b) => <NameCell title={v} subtitle={b.channel?.name} /> },
    { key: 'status', title: 'Status', render: (v) => <StatusBadge map={BROADCAST_STATUS} status={v} /> },
    { key: 'recipientCount', title: 'Recipients', render: (v) => v || '–' },
    { key: 'scheduledAt', title: 'Schedule', render: (_, b) => <span className="text-ink-2">{when(b)}</span> },
    { key: 'actions', title: '', render: (_, b) => (['draft', 'completed', 'cancelled'].includes(b.status) ? <div className="flex justify-end"><RowAction label={`Delete ${b.name}`} icon={Trash2} danger onClick={() => remove(b)} /></div> : null) },
  ]

  return (
    <Page
      breadcrumb={[{ label: 'Marketing' }, { label: 'Broadcasts' }]} title="Broadcasts"
      subtitle="Send an approved WhatsApp template to a Grow audience. Opted-out contacts are left out."
      actions={<Button rounded="pill" onClick={() => setComposing(true)} disabled={!channels.length}><Plus className="mr-2 h-4 w-4" />New broadcast</Button>}
    >
      {!channels.length && <Notice>Connect a WhatsApp number under Settings, then Channels, to send broadcasts.</Notice>}
      <Notice tone="error">{err}</Notice>
      <KpiRow>
        <KPICard title="Broadcasts" value={all.length} subtitle="All time" />
        <KPICard title="Scheduled" value={count('scheduled')} subtitle={`${count('sending')} sending now`} />
        <KPICard title="Completed" value={count('completed')} subtitle={`${count('paused')} paused`} />
        <KPICard title="Recipients" value={all.reduce((n, b) => n + (b.recipientCount || 0), 0).toLocaleString()} subtitle="Across broadcasts" />
      </KpiRow>
      <TabsWithActions
        variant="pill"
        tabs={[['all', 'All'], ['draft', 'Draft'], ['scheduled', 'Scheduled'], ['sending', 'Sending'], ['completed', 'Completed']].map(([key, l]) => ({ key, label: l, badge: key === 'all' ? all.length : count(key) }))}
        activeTab={tab}
        onTabChange={setTab}
        showSearch
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search broadcasts"
        showAdd={channels.length > 0}
        onAddClick={() => setComposing(true)}
        addTitle="New broadcast"
      />
      <DataTable
        columns={columns}
        rows={shown}
        loading={rows === null && !err}
        onRowClick={(b) => router.push(`/campaigns/${b.id}`)}
        empty={<EmptyState title="No broadcasts here" description="Create one to reach your opted-in contacts." />}
      />
      <Modal isOpen={composing} onClose={() => setComposing(false)} title="New broadcast" size="xl">
        {composing ? <Composer channels={channels} onCancel={() => setComposing(false)} onCreated={() => { setComposing(false); load() }} /> : null}
      </Modal>
    </Page>
  )
}
