'use client'

import { useMemo, useState } from 'react'
import { Button, EmptyState, Input, Modal, SelectField, TabsWithActions, Textarea } from '@webfudge/ui'
import { Trash2 } from 'lucide-react'
import { useApi } from '../lib/useApi'
import { DataTable, ModalActions, Notice, Page } from './shared'

/**
 * List + create/edit modal for a simple collection (customers, items).
 * fields: [{ key, label, type?: 'text'|'number'|'textarea'|'select'|'email', options?, placeholder?, wide? }]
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
    <Page title={title} subtitle={subtitle}>
      <Notice error={error} />
      <TabsWithActions
        variant="pill"
        showTabs={false}
        showSearch
        searchQuery={q}
        onSearchChange={setQ}
        searchPlaceholder={`Search ${title.toLowerCase()}`}
        showAdd
        onAddClick={() => open(null)}
        addTitle={`New ${noun}`}
      />
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading && !data}
        onRowClick={open}
        empty={<EmptyState title={`No ${title.toLowerCase()} yet`} description={`Add your first ${noun} to use it on invoices.`} action={<Button rounded="pill" onClick={() => open(null)}>New {noun}</Button>} />}
      />
      <Modal isOpen={editing !== null} onClose={close} title={editing?.id ? `Edit ${noun}` : `New ${noun}`} size="lg">
        <div className="space-y-4">
          <Notice error={saveError} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {fields.map((f) => (
              <div key={f.key} className={f.type === 'textarea' || f.wide ? 'sm:col-span-2' : ''}>
                {f.type === 'textarea' ? (
                  <Textarea label={f.label} rows={3} value={form[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} />
                ) : f.type === 'select' ? (
                  <SelectField label={f.label} value={form[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)}>
                    {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                  </SelectField>
                ) : (
                  <Input label={f.label} type={f.type === 'number' ? 'number' : f.type === 'email' ? 'email' : 'text'} step={f.type === 'number' ? '0.01' : undefined} placeholder={f.placeholder} value={form[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} />
                )}
              </div>
            ))}
          </div>
          <ModalActions>
            {editing?.id && <Button variant="danger" rounded="pill" onClick={archive} className="mr-auto"><Trash2 className="h-4 w-4" />Delete</Button>}
            <Button variant="secondary" rounded="pill" onClick={close}>Cancel</Button>
            <Button loading={saving} rounded="pill" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
          </ModalActions>
        </div>
      </Modal>
    </Page>
  )
}
