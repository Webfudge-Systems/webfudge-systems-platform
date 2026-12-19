'use client'

import { useMemo, useState } from 'react'
import { Select } from '@webfudge/ui'
import { Plus, Search } from 'lucide-react'
import { useApi } from '../lib/useApi'
import { Page, PageHeader, Button, Modal, Field, inputCls, Table, Empty, ErrorNote } from './ui'

/**
 * List + create/edit modal for a simple collection (customers, items).
 * fields: [{ key, label, type?: 'text'|'number'|'textarea'|'select'|'email', options?, placeholder? }]
 */
export default function ResourcePage({ title, subtitle, noun, api, columns, fields, defaults = {}, searchKeys = [] }) {
  const { data, error, loading, reload } = useApi(() => api.list({ sort: 'createdAt:desc' }), [])
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)

  const rows = useMemo(() => {
    const all = data?.data || []
    const s = q.trim().toLowerCase()
    return s ? all.filter((r) => searchKeys.some((k) => String(r[k] || '').toLowerCase().includes(s))) : all
  }, [data, q, searchKeys])

  const open = (row) => { setSaveError(null); setForm(row ? { ...row } : { ...defaults }); setEditing(row || {}) }
  const close = () => setEditing(null)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  async function save() {
    setSaving(true); setSaveError(null)
    try {
      const body = {}
      for (const f of fields) if (form[f.key] !== undefined) body[f.key] = f.type === 'number' ? Number(form[f.key] || 0) : form[f.key]
      if (editing?.id) await api.update(editing.id, body); else await api.create(body)
      close(); await reload()
    } catch (e) { setSaveError(e) } finally { setSaving(false) }
  }
  async function archive() {
    if (!window.confirm(`Delete this ${noun}? Invoices already created keep their own copy.`)) return
    try { await api.remove(editing.id); close(); await reload() } catch (e) { setSaveError(e) }
  }

  return (
    <Page>
      <PageHeader title={title} subtitle={subtitle} actions={<Button onClick={() => open(null)}><Plus className="h-4 w-4" />New {noun}</Button>} />
      <ErrorNote error={error} />
      <div className="relative mb-4 max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-3" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${title.toLowerCase()}…`} className={`${inputCls} pl-9`} aria-label={`Search ${title}`} />
      </div>
      {loading && !data ? <p className="text-sm text-ink-3">Loading…</p> : (
        <Table columns={columns} rows={rows} onRowClick={open}
          empty={<Empty title={`No ${title.toLowerCase()} yet`} hint={`Add your first ${noun} to use it on invoices.`} action={<Button onClick={() => open(null)}>New {noun}</Button>} />} />
      )}
      <Modal open={editing !== null} onClose={close} title={editing?.id ? `Edit ${noun}` : `New ${noun}`}
        footer={<>
          {editing?.id && <Button variant="danger" onClick={archive} className="mr-auto">Delete</Button>}
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
        </>}>
        <ErrorNote error={saveError} />
        <div className="grid grid-cols-2 gap-3">
          {fields.map((f) => (
            <div key={f.key} className={f.type === 'textarea' || f.wide ? 'col-span-2' : ''}>
              <Field label={f.label}>
                {f.type === 'textarea' ? <textarea rows={3} className={inputCls} value={form[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} />
                  : f.type === 'select' ? <Select value={form[f.key] ?? ''} onChange={(v) => set(f.key, v)} options={[...(f.options).map((o) => ({ value: o, label: o }))]} allowEmpty={false} />
                  : <input className={inputCls} type={f.type === 'number' ? 'number' : f.type === 'email' ? 'email' : 'text'} step={f.type === 'number' ? '0.01' : undefined} placeholder={f.placeholder} value={form[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} />}
              </Field>
            </div>
          ))}
        </div>
      </Modal>
    </Page>
  )
}
