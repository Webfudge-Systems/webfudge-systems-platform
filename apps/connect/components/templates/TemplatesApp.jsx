'use client'

import { Button, Card, EmptyState, Input, KPICard, Modal, SelectField, TabsWithActions, Textarea } from '@webfudge/ui'
import { useCallback, useEffect, useState } from 'react'
import { Plus, RefreshCw, Trash2, Send, Pencil } from 'lucide-react'
import { useConnectRole } from '../../lib/useConnectRole'
import { connectCan } from '../../lib/roles'
import { listTemplates, createTemplate, saveTemplate, deleteTemplate, submitTemplate, syncTemplates, listWhatsappChannels, MAPPING_SOURCES, extractVars } from '../../lib/templatesApi'
import Bubble from './Bubble'
import { DataTable, KpiRow, NameCell, Notice, Page, RowAction, StatusBadge } from '../shared'

const STATUS = {
  draft: ['Draft', 'default'],
  pending: ['Pending approval', 'warning'],
  approved: ['Approved', 'success'],
  rejected: ['Rejected', 'danger'],
  paused: ['Paused', 'warning'],
  disabled: ['Disabled', 'default'],
}
const EDITABLE = ['draft', 'rejected']
const blank = (channelId) => ({ channelId, name: '', category: 'utility', language: 'en', header: { type: 'none' }, body: '', footer: '', buttons: [], examples: { body: [] }, variableMapping: {} })
const label = 'block text-xs font-medium text-ink-2'

export default function TemplatesApp() {
  const { role } = useConnectRole()
  const canManage = role && connectCan(role, 'templates')
  const [items, setItems] = useState(null)
  const [channels, setChannels] = useState([])
  const [form, setForm] = useState(null) // draft being created / edited
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')

  const load = useCallback(() => listTemplates().then(setItems).catch((e) => setErr(e.message)), [])
  useEffect(() => { load(); listWhatsappChannels().then(setChannels).catch(() => {}) }, [load])

  const run = async (fn, ok) => {
    setBusy(true); setErr(''); setNote('')
    try { await fn(); if (ok) setNote(ok); await load() } catch (e) { setErr(e.details?.errors?.join('. ') || e.message) } finally { setBusy(false) }
  }
  const save = () => run(async () => {
    const { id, status, ...rest } = form
    const body = { ...rest, examples: { body: (form.examples?.body || []).map((v) => v || '') } }
    if (id) await saveTemplate(id, body); else await createTemplate(body)
    setForm(null)
  }, 'Saved')

  const vars = form ? extractVars(form.body) : []
  const set = (patch) => setForm({ ...form, ...patch })
  const setEx = (i, v) => { const b = [...(form.examples?.body || [])]; b[i] = v; set({ examples: { body: b } }) }

  const all = items || []
  const count = (k) => all.filter((t) => t.status === k).length
  const term = search.trim().toLowerCase()
  const rows = all.filter((t) => (tab === 'all' || t.status === tab) && (!term || `${t.name} ${t.body}`.toLowerCase().includes(term)))
  const newTemplate = () => setForm(blank(channels[0]?.id))
  const columns = [
    { key: 'name', title: 'Template', render: (_, t) => <NameCell title={t.name} subtitle={t.status === 'rejected' && t.rejectionReason ? `Rejected: ${t.rejectionReason}` : t.body} /> },
    { key: 'category', title: 'Category', render: (v) => <span className="capitalize text-ink-2">{v}</span> },
    { key: 'language', title: 'Language' },
    { key: 'status', title: 'Status', render: (v) => <StatusBadge map={STATUS} status={v} /> },
    ...(canManage ? [{
      key: 'actions', title: '', render: (_, t) => (
        <div className="flex justify-end gap-1">
          {EDITABLE.includes(t.status) && <RowAction label={`Edit ${t.name}`} icon={Pencil} onClick={() => setForm({ ...t })} />}
          {EDITABLE.includes(t.status) && <RowAction label={`Submit ${t.name}`} icon={Send} disabled={busy} onClick={() => run(() => submitTemplate(t.id), 'Submitted for approval')} />}
          <RowAction label={`Delete ${t.name}`} icon={Trash2} danger disabled={busy} onClick={() => window.confirm(`Delete ${t.name}? A copy already submitted stays in your Gupshup account.`) && run(() => deleteTemplate(t.id), 'Deleted')} />
        </div>
      ),
    }] : []),
  ]

  return (
    <Page
      breadcrumb={[{ label: 'Marketing' }, { label: 'Templates' }]} title="Templates"
      subtitle="Pre-approved WhatsApp messages you can send outside the 24-hour window."
      actions={canManage ? (
        <>
          <Button variant="secondary" rounded="pill" disabled={busy || !channels.length} onClick={() => run(async () => { for (const c of channels) await syncTemplates(c.id) }, 'Statuses synced')}><RefreshCw className="mr-2 h-4 w-4" />Sync status</Button>
          <Button rounded="pill" disabled={!channels.length} onClick={newTemplate}><Plus className="mr-2 h-4 w-4" />New template</Button>
        </>
      ) : null}
    >
      <Notice tone="error">{form ? '' : err}</Notice>
      <Notice tone="success">{note}</Notice>
      {canManage && !channels.length && <Notice>Connect a WhatsApp (Gupshup) channel in Settings, then Channels, to create templates.</Notice>}

      <KpiRow>
        <KPICard title="Templates" value={all.length} subtitle="All languages" />
        <KPICard title="Approved" value={count('approved')} subtitle="Ready to send" />
        <KPICard title="Pending approval" value={count('pending')} subtitle="With Meta" />
        <KPICard title="Rejected" value={count('rejected')} subtitle="Need changes" />
      </KpiRow>

      <TabsWithActions
        variant="pill"
        tabs={[['all', 'All'], ['draft', 'Draft'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected']].map(([key, l]) => ({ key, label: l, badge: key === 'all' ? all.length : count(key) }))}
        activeTab={tab}
        onTabChange={setTab}
        showSearch
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search templates"
        showAdd={Boolean(canManage && channels.length)}
        onAddClick={newTemplate}
        addTitle="New template"
      />

      <DataTable
        columns={columns}
        rows={rows}
        loading={items === null && !err}
        empty={<EmptyState title="No templates here" description="Create a template and submit it for approval." />}
      />

      <Modal isOpen={Boolean(form && canManage)} onClose={() => setForm(null)} title={form?.id ? 'Edit template' : 'New template'} size="xl">
        {form ? (
          <div className="grid gap-5 lg:grid-cols-[1fr_18rem]" aria-label="Template editor">
            <div className="lg:col-span-2 empty:hidden"><Notice tone="error">{err}</Notice></div>
            <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className={label}>Name<Input aria-label="Name" value={form.name} onChange={(e) => set({ name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} placeholder="order_update" disabled={Boolean(form.id) && form.status !== 'draft' && form.status !== 'rejected'} /></label>
              <label className={label}>Category
                <SelectField aria-label="Category" value={form.category} onChange={(e) => set({ category: e.target.value })}><option value="utility">Utility</option><option value="marketing">Marketing</option><option value="authentication">Authentication</option></SelectField>
              </label>
              <label className={label}>Language<Input aria-label="Language" value={form.language} onChange={(e) => set({ language: e.target.value })} /></label>
            </div>
            <label className={label}>Header (optional)
              <div className="flex gap-2">
                <SelectField aria-label="Header type" containerClassName="w-36" value={form.header?.type || 'none'} onChange={(e) => set({ header: { type: e.target.value } })}>{['none', 'text', 'image', 'video', 'document'].map((t) => <option key={t}>{t}</option>)}</SelectField>
                {form.header?.type === 'text' && <Input aria-label="Header text" value={form.header.text || ''} onChange={(e) => set({ header: { type: 'text', text: e.target.value } })} />}
                {form.header?.type && !['none', 'text'].includes(form.header.type) && <Input aria-label="Sample media URL" placeholder="https://… sample file" value={form.header.mediaUrl || ''} onChange={(e) => set({ header: { type: form.header.type, mediaUrl: e.target.value } })} />}
              </div>
            </label>
            <label className={label}>Body <span className="font-normal text-ink-2">use {'{{1}}'}, {'{{2}}'} for variables</span>
              <Textarea aria-label="Body" rows={4} value={form.body} onChange={(e) => set({ body: e.target.value })} maxLength={1024} />
            </label>
            {vars.map((n, i) => (
              <div key={n} className="grid gap-2 sm:grid-cols-2">
                <label className={label}>{`{{${n}}}`} sample value<Input aria-label={`Sample for {{${n}}}`} value={form.examples?.body?.[i] || ''} onChange={(e) => setEx(i, e.target.value)} /></label>
                <label className={label}>{`{{${n}}}`} fills from
                  <SelectField aria-label={`Source for {{${n}}}`} value={form.variableMapping?.[n] || ''} onChange={(e) => set({ variableMapping: { ...form.variableMapping, [n]: e.target.value } })}>
                    {MAPPING_SOURCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </SelectField>
                </label>
              </div>
            ))}
            <label className={label}>Footer (optional)<Input aria-label="Footer" value={form.footer || ''} onChange={(e) => set({ footer: e.target.value })} maxLength={60} /></label>
            <div className="text-xs font-medium">Buttons (optional)
              {(form.buttons || []).map((b, i) => (
                <div key={i} className="mt-1 flex gap-2">
                  <SelectField aria-label="Button type" containerClassName="w-36" value={b.type} onChange={(e) => set({ buttons: form.buttons.map((x, j) => (j === i ? { type: e.target.value, text: x.text } : x)) })}><option value="quick_reply">Quick reply</option><option value="url">URL</option><option value="call">Call</option></SelectField>
                  <Input aria-label="Button text" value={b.text} maxLength={25} onChange={(e) => set({ buttons: form.buttons.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
                  {b.type === 'url' && <Input aria-label="Button URL" placeholder="https://" value={b.url || ''} onChange={(e) => set({ buttons: form.buttons.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })} />}
                  {b.type === 'call' && <Input aria-label="Button phone" placeholder="+91…" value={b.phone || ''} onChange={(e) => set({ buttons: form.buttons.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)) })} />}
                  <button aria-label="Remove button" onClick={() => set({ buttons: form.buttons.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4 text-ink-2" /></button>
                </div>
              ))}
              {(form.buttons || []).length < 10 && <button type="button" onClick={() => set({ buttons: [...(form.buttons || []), { type: 'quick_reply', text: '' }] })} className="mt-1 block text-accent">+ Add button</button>}
            </div>
            <div className="flex gap-2 pt-1">
              <Button rounded="pill" disabled={busy} onClick={save}>Save draft</Button>
              <Button variant="secondary" rounded="pill" onClick={() => setForm(null)}>Cancel</Button>
            </div>
          </div>
          <div>
            <h2 className="mb-2 text-xs font-semibold uppercase text-ink-2">Preview</h2>
            <div className="rounded-card bg-[#e5ddd5] p-3"><Bubble tpl={form} values={vars.map((_, i) => form.examples?.body?.[i] || '')} /></div>
          </div>
          </div>
        ) : null}
      </Modal>
    </Page>
  )
}
