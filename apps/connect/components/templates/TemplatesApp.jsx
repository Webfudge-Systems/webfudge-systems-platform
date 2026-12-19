'use client'

import { SelectField } from '@webfudge/ui'
import { useCallback, useEffect, useState } from 'react'
import { Plus, RefreshCw, Trash2, Send } from 'lucide-react'
import { useConnectRole } from '../../lib/useConnectRole'
import { connectCan } from '../../lib/roles'
import { listTemplates, createTemplate, saveTemplate, deleteTemplate, submitTemplate, syncTemplates, listWhatsappChannels, MAPPING_SOURCES, extractVars } from '../../lib/templatesApi'
import Bubble from './Bubble'

const STATUS = {
  draft: ['Draft', 'bg-canvas text-ink-2 dark:bg-neutral-800 dark:text-neutral-300'],
  pending: ['Pending approval', 'bg-sand-soft text-sand-ink dark:bg-amber-950 dark:text-amber-200'],
  approved: ['Approved', 'bg-sage text-sage-ink dark:bg-emerald-950 dark:text-emerald-300'],
  rejected: ['Rejected', 'bg-rose-soft text-rose-ink dark:bg-red-950 dark:text-red-300'],
  paused: ['Paused', 'bg-sand-soft text-orange-800 dark:bg-orange-950 dark:text-orange-300'],
  disabled: ['Disabled', 'bg-canvas-2 text-ink-2 dark:bg-neutral-800 dark:text-neutral-400'],
}
const blank = (channelId) => ({ channelId, name: '', category: 'utility', language: 'en', header: { type: 'none' }, body: '', footer: '', buttons: [], examples: { body: [] }, variableMapping: {} })
const field = 'w-full rounded-lg border border-line bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950'

export default function TemplatesApp() {
  const { role } = useConnectRole()
  const canManage = role && connectCan(role, 'templates')
  const [items, setItems] = useState(null)
  const [channels, setChannels] = useState([])
  const [form, setForm] = useState(null) // draft being created / edited
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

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

  return (
    <main className="mx-auto max-w-5xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">WhatsApp templates</h1>
          <p className="text-sm text-ink-2 dark:text-neutral-400">Pre-approved messages you can send outside the 24-hour window. Submit one, then sync to see the approval result.</p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <button disabled={busy || !channels.length} onClick={() => run(async () => { for (const c of channels) await syncTemplates(c.id) }, 'Statuses synced')} className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm dark:border-neutral-700"><RefreshCw className="h-4 w-4" />Sync status</button>
            <button disabled={!channels.length} onClick={() => setForm(blank(channels[0]?.id))} className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"><Plus className="h-4 w-4" />New template</button>
          </div>
        )}
      </div>
      {err && <p role="alert" className="mt-3 rounded-lg bg-rose-soft px-3 py-2 text-sm text-rose-ink dark:bg-red-950 dark:text-red-300">{err}</p>}
      {note && <p role="status" className="mt-3 text-sm text-sage-ink dark:text-emerald-300">{note}</p>}
      {canManage && !channels.length && <p className="mt-3 text-sm text-ink-2">Connect a WhatsApp (Gupshup) channel in Settings → Channels to create templates.</p>}

      {form && canManage && (
        <section className="mt-5 grid gap-5 rounded-card border border-line p-4 dark:border-neutral-800 lg:grid-cols-[1fr_20rem]" aria-label="Template editor">
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-xs font-medium">Name<input aria-label="Name" className={field} value={form.name} onChange={(e) => set({ name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} placeholder="order_update" disabled={Boolean(form.id) && form.status !== 'draft' && form.status !== 'rejected'} /></label>
              <label className="text-xs font-medium">Category
                <SelectField aria-label="Category" className={field} value={form.category} onChange={(e) => set({ category: e.target.value })}><option value="utility">Utility</option><option value="marketing">Marketing</option><option value="authentication">Authentication</option></SelectField>
              </label>
              <label className="text-xs font-medium">Language<input aria-label="Language" className={field} value={form.language} onChange={(e) => set({ language: e.target.value })} /></label>
            </div>
            <label className="block text-xs font-medium">Header (optional)
              <div className="flex gap-2">
                <SelectField aria-label="Header type" className={`${field} w-32`} value={form.header?.type || 'none'} onChange={(e) => set({ header: { type: e.target.value } })}>{['none', 'text', 'image', 'video', 'document'].map((t) => <option key={t}>{t}</option>)}</SelectField>
                {form.header?.type === 'text' && <input aria-label="Header text" className={field} value={form.header.text || ''} onChange={(e) => set({ header: { type: 'text', text: e.target.value } })} />}
                {form.header?.type && !['none', 'text'].includes(form.header.type) && <input aria-label="Sample media URL" placeholder="https://… sample file" className={field} value={form.header.mediaUrl || ''} onChange={(e) => set({ header: { type: form.header.type, mediaUrl: e.target.value } })} />}
              </div>
            </label>
            <label className="block text-xs font-medium">Body <span className="font-normal text-ink-2">use {'{{1}}'}, {'{{2}}'} for variables</span>
              <textarea aria-label="Body" rows={4} className={field} value={form.body} onChange={(e) => set({ body: e.target.value })} maxLength={1024} />
            </label>
            {vars.map((n, i) => (
              <div key={n} className="grid gap-2 sm:grid-cols-2">
                <label className="text-xs font-medium">{`{{${n}}}`} sample value<input aria-label={`Sample for {{${n}}}`} className={field} value={form.examples?.body?.[i] || ''} onChange={(e) => setEx(i, e.target.value)} /></label>
                <label className="text-xs font-medium">{`{{${n}}}`} fills from
                  <SelectField aria-label={`Source for {{${n}}}`} className={field} value={form.variableMapping?.[n] || ''} onChange={(e) => set({ variableMapping: { ...form.variableMapping, [n]: e.target.value } })}>
                    {MAPPING_SOURCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </SelectField>
                </label>
              </div>
            ))}
            <label className="block text-xs font-medium">Footer (optional)<input aria-label="Footer" className={field} value={form.footer || ''} onChange={(e) => set({ footer: e.target.value })} maxLength={60} /></label>
            <div className="text-xs font-medium">Buttons (optional)
              {(form.buttons || []).map((b, i) => (
                <div key={i} className="mt-1 flex gap-2">
                  <SelectField aria-label="Button type" className={`${field} w-32`} value={b.type} onChange={(e) => set({ buttons: form.buttons.map((x, j) => (j === i ? { type: e.target.value, text: x.text } : x)) })}><option value="quick_reply">Quick reply</option><option value="url">URL</option><option value="call">Call</option></SelectField>
                  <input aria-label="Button text" className={field} value={b.text} maxLength={25} onChange={(e) => set({ buttons: form.buttons.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
                  {b.type === 'url' && <input aria-label="Button URL" placeholder="https://" className={field} value={b.url || ''} onChange={(e) => set({ buttons: form.buttons.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })} />}
                  {b.type === 'call' && <input aria-label="Button phone" placeholder="+91…" className={field} value={b.phone || ''} onChange={(e) => set({ buttons: form.buttons.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)) })} />}
                  <button aria-label="Remove button" onClick={() => set({ buttons: form.buttons.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4 text-ink-2" /></button>
                </div>
              ))}
              {(form.buttons || []).length < 10 && <button type="button" onClick={() => set({ buttons: [...(form.buttons || []), { type: 'quick_reply', text: '' }] })} className="mt-1 block text-accent">+ Add button</button>}
            </div>
            <div className="flex gap-2 pt-1">
              <button disabled={busy} onClick={save} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">Save draft</button>
              <button onClick={() => setForm(null)} className="rounded-lg border border-line px-4 py-2 text-sm dark:border-neutral-700">Cancel</button>
            </div>
          </div>
          <div>
            <h2 className="mb-2 text-xs font-semibold uppercase text-ink-2">Preview</h2>
            <div className="rounded-card bg-[#e5ddd5] p-3 dark:bg-neutral-900"><Bubble tpl={form} values={vars.map((_, i) => form.examples?.body?.[i] || '')} /></div>
          </div>
        </section>
      )}

      <ul className="mt-6 divide-y divide-line rounded-card border border-line dark:divide-neutral-800 dark:border-neutral-800">
        {items && !items.length && <li className="px-4 py-6 text-sm text-ink-2">No templates yet.</li>}
        {(items || []).map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{t.name} <span className="font-normal text-ink-2">· {t.language} · {t.category}</span></div>
              <div className="truncate text-xs text-ink-2 dark:text-neutral-400">{t.body}</div>
              {t.status === 'rejected' && t.rejectionReason && <div className="text-xs text-rose-ink dark:text-red-300">Rejected: {t.rejectionReason}</div>}
            </div>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[t.status]?.[1]}`}>{STATUS[t.status]?.[0] || t.status}</span>
            {canManage && (
              <div className="flex gap-2 text-xs">
                {['draft', 'rejected'].includes(t.status) && <button onClick={() => setForm({ ...t, status: t.status })} className="rounded border border-line px-2 py-1 dark:border-neutral-700">Edit</button>}
                {['draft', 'rejected'].includes(t.status) && <button disabled={busy} onClick={() => run(() => submitTemplate(t.id), 'Submitted for approval')} className="flex items-center gap-1 rounded bg-accent px-2 py-1 font-medium text-white"><Send className="h-3 w-3" />Submit</button>}
                <button aria-label={`Delete ${t.name}`} disabled={busy} onClick={() => window.confirm(`Delete ${t.name}? A copy already submitted stays in your Gupshup account.`) && run(() => deleteTemplate(t.id), 'Deleted')}><Trash2 className="h-4 w-4 text-ink-2" /></button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </main>
  )
}
