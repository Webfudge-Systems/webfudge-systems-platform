'use client'

import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Plus, Trash2, UploadCloud } from 'lucide-react'
import { useConnectRole } from '../../lib/useConnectRole'
import { connectCan } from '../../lib/roles'
import * as api from '../../lib/commerceApi'

const field = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950'
const SYNC = { local: 'Not in Meta catalog', pending: 'Needs re-sync', synced: 'In Meta catalog', error: 'Sync failed' }
const blank = { name: '', retailerId: '', price: '', gstRate: '18', imageUrl: '', description: '' }

/** Catalog manager (C16): products linked from Grow or added by hand, Meta catalog id, payment settings, recent orders. */
export default function CatalogApp() {
  const { role } = useConnectRole()
  const canManage = role && connectCan(role, 'templates')
  const canSettings = role && connectCan(role, 'settings')
  const [items, setItems] = useState(null)
  const [orders, setOrders] = useState([])
  const [settings, setSettings] = useState(null)
  const [form, setForm] = useState(null)
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => Promise.all([api.listCatalog().then(setItems), api.listOrders().then(setOrders), api.getSettings().then(setSettings)]).catch((e) => setErr(e.message)), [])
  useEffect(() => { load() }, [load])
  const run = async (fn, ok) => {
    setBusy(true); setErr(''); setNote('')
    try { const r = await fn(); if (ok) setNote(typeof ok === 'function' ? ok(r) : ok); await load() } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const save = () => run(async () => {
    const body = { ...form, price: form.price === '' ? undefined : Number(form.price), gstRate: Number(form.gstRate) }
    if (form.id) { delete body.retailerId; await api.saveItem(form.id, body) } else await api.createItem(body)
    setForm(null)
  }, 'Saved')

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Catalog &amp; orders</h1>
          <p className="text-sm text-gray-500">Products your team can send in WhatsApp chats, and orders customers place and pay for there.</p>
        </div>
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => run(api.syncGrow, (r) => `Grow products: ${r.created} added, ${r.updated} updated`)} className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"><RefreshCw className="h-4 w-4" />Import from Grow</button>
            <button disabled={busy} onClick={() => run(api.pushCatalog, (r) => `${r.synced} product(s) marked as synced (${r.mode} mode)`)} className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"><UploadCloud className="h-4 w-4" />Sync to Meta catalog</button>
            <button onClick={() => setForm({ ...blank })} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700"><Plus className="h-4 w-4" />Add product</button>
          </div>
        ) : null}
      </header>
      {err ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{err}</p> : null}
      {note ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{note}</p> : null}

      {form ? (
        <section className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-neutral-800" aria-label="Product form">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Name<input className={field} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="text-sm">Product code<input className={field} value={form.retailerId || ''} disabled={Boolean(form.id)} onChange={(e) => setForm({ ...form, retailerId: e.target.value })} placeholder="Same as in your Meta catalog" /></label>
            <label className="text-sm">Price (₹, before GST)<input className={field} inputMode="decimal" value={form.price ?? ''} onChange={(e) => setForm({ ...form, price: e.target.value })} /></label>
            <label className="text-sm">GST %<input className={field} inputMode="decimal" value={form.gstRate ?? ''} onChange={(e) => setForm({ ...form, gstRate: e.target.value })} /></label>
            <label className="text-sm sm:col-span-2">Image link (https)<input className={field} value={form.imageUrl || ''} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} /></label>
            <label className="text-sm sm:col-span-2">Description<textarea rows={2} className={field} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          </div>
          <div className="flex gap-2">
            <button disabled={busy || !form.name.trim()} onClick={save} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40">Save</button>
            <button onClick={() => setForm(null)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm dark:border-neutral-700">Cancel</button>
          </div>
        </section>
      ) : null}

      <section aria-label="Products">
        {items === null ? <p className="text-sm text-gray-500">Loading…</p> : !items.length ? (
          <p className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-neutral-700">No products yet. {canManage ? 'Import your Grow products or add one by hand.' : 'A manager can add products.'}</p>
        ) : (
          <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 dark:divide-neutral-800 dark:border-neutral-800">
            {items.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{i.name} {!i.active ? <span className="text-xs text-gray-400">(hidden)</span> : null}</p>
                  <p className="text-xs text-gray-500">{i.retailerId} · {i.source === 'grow' ? 'From Grow' : 'Added here'} · {SYNC[i.syncState] || i.syncState}</p>
                </div>
                <span className="text-sm tabular-nums">{api.inr(i.pricePaise)} <span className="text-xs text-gray-400">+ {i.gstRate}% GST</span></span>
                {canManage ? (
                  <span className="flex gap-1">
                    <button onClick={() => setForm({ id: i.id, name: i.name, retailerId: i.retailerId, price: String(i.pricePaise / 100), gstRate: String(i.gstRate), imageUrl: i.imageUrl || '', description: i.description || '' })} className="rounded px-2 py-1 text-xs hover:bg-gray-100 dark:hover:bg-neutral-800">Edit</button>
                    <button onClick={() => run(() => api.saveItem(i.id, { active: !i.active }))} className="rounded px-2 py-1 text-xs hover:bg-gray-100 dark:hover:bg-neutral-800">{i.active ? 'Hide' : 'Show'}</button>
                    <button aria-label={`Delete ${i.name}`} onClick={() => window.confirm(`Delete ${i.name}?`) && run(() => api.deleteItem(i.id))} className="rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950"><Trash2 className="h-4 w-4" /></button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {settings ? (
        <section className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-neutral-800" aria-label="Catalog and payment settings">
          <h2 className="text-sm font-semibold">Settings</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Meta catalog id<input className={field} disabled={!canSettings} defaultValue={settings.catalogId || ''} onBlur={(e) => e.target.value !== (settings.catalogId || '') && run(() => api.saveSettings({ catalogId: e.target.value }), 'Saved')} placeholder="From Meta Commerce Manager" /></label>
            <label className="text-sm">Payment link lasts (minutes)<input className={field} disabled={!canSettings} type="number" min="15" defaultValue={settings.paymentExpiryMinutes} onBlur={(e) => Number(e.target.value) !== settings.paymentExpiryMinutes && run(() => api.saveSettings({ paymentExpiryMinutes: Number(e.target.value) }), 'Saved')} /></label>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!canSettings} checked={settings.autoRequestPayment} onChange={(e) => run(() => api.saveSettings({ autoRequestPayment: e.target.checked }), 'Saved')} />Send a UPI payment request automatically when a customer places an order in WhatsApp</label>
          <p className="text-xs text-gray-500">Payments run in <strong>{settings.mode}</strong> mode. Payment keys are added by your Webfudge admin on the server, never here.{!settings.catalogId ? ' Without a Meta catalog id, products go out as plain text lists.' : ''}</p>
        </section>
      ) : null}

      <section aria-label="Recent orders">
        <h2 className="mb-2 text-sm font-semibold">Recent orders</h2>
        {!orders.length ? <p className="text-sm text-gray-500">No orders yet.</p> : (
          <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 dark:divide-neutral-800 dark:border-neutral-800">
            {orders.slice(0, 20).map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="font-medium">#{o.id}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${api.ORDER_STATUS[o.status]?.[1]}`}>{api.ORDER_STATUS[o.status]?.[0] || o.status}</span>
                <span className="min-w-0 flex-1 truncate text-gray-500">{o.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</span>
                <span className="tabular-nums">{api.inr(o.totalPaise)}</span>
                {o.conversationId ? <a className="text-xs text-emerald-700 underline dark:text-emerald-400" href={`/inbox?conversation=${o.conversationId}`}>Open chat</a> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
