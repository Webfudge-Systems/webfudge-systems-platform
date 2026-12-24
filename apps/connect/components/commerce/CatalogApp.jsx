'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button, Card, Checkbox, EmptyState, Input, KPICard, Modal, TabsWithActions, Textarea } from '@webfudge/ui'
import { DataTable, KpiRow, NameCell, Notice, Page, RowAction, StatusBadge } from '../shared'
import { RefreshCw, Plus, Trash2, UploadCloud, Pencil, Eye, EyeOff, MessageSquare } from 'lucide-react'
import { useConnectRole } from '../../lib/useConnectRole'
import { connectCan } from '../../lib/roles'
import * as api from '../../lib/commerceApi'

const ORDER_TONE = { cart: 'default', placed: 'info', payment_pending: 'warning', paid: 'success', failed: 'danger', cancelled: 'default' }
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
  const [tab, setTab] = useState('products')
  const [search, setSearch] = useState('')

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

  const statusMap = Object.fromEntries(Object.entries(api.ORDER_STATUS).map(([k, [l]]) => [k, [l, ORDER_TONE[k]]]))
  const all = items || []
  const term = search.trim().toLowerCase()
  const products = all.filter((i) => !term || `${i.name} ${i.retailerId}`.toLowerCase().includes(term))
  const paid = orders.filter((o) => o.status === 'paid')
  const edit = (i) => setForm({ id: i.id, name: i.name, retailerId: i.retailerId, price: String(i.pricePaise / 100), gstRate: String(i.gstRate), imageUrl: i.imageUrl || '', description: i.description || '' })
  const put = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const productColumns = [
    { key: 'name', title: 'Product', render: (v, i) => <NameCell title={i.active ? v : `${v} (hidden)`} subtitle={i.retailerId} /> },
    { key: 'pricePaise', title: 'Price', render: (v, i) => <span className="tabular-nums">{api.inr(v)} <span className="text-xs text-ink-3">+ {i.gstRate}% GST</span></span> },
    { key: 'source', title: 'Source', render: (v) => (v === 'grow' ? 'From Grow' : 'Added here') },
    { key: 'syncState', title: 'Meta catalog', render: (v) => <span className="text-ink-2">{SYNC[v] || v}</span> },
    ...(canManage ? [{
      key: 'actions', title: '', render: (_, i) => (
        <div className="flex justify-end gap-1">
          <RowAction label={`Edit ${i.name}`} icon={Pencil} onClick={() => edit(i)} />
          <RowAction label={i.active ? `Hide ${i.name}` : `Show ${i.name}`} icon={i.active ? EyeOff : Eye} onClick={() => run(() => api.saveItem(i.id, { active: !i.active }))} />
          <RowAction label={`Delete ${i.name}`} icon={Trash2} danger onClick={() => window.confirm(`Delete ${i.name}?`) && run(() => api.deleteItem(i.id))} />
        </div>
      ),
    }] : []),
  ]
  const orderColumns = [
    { key: 'id', title: 'Order', render: (v) => <span className="font-semibold">#{v}</span> },
    { key: 'status', title: 'Status', render: (v) => <StatusBadge map={statusMap} status={v} /> },
    { key: 'items', title: 'Items', render: (v) => <span className="block max-w-xs truncate text-ink-2">{v.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</span> },
    { key: 'totalPaise', title: 'Total', render: (v) => <span className="tabular-nums">{api.inr(v)}</span> },
    { key: 'conversationId', title: '', render: (v) => (v ? <div className="flex justify-end"><RowAction label="Open chat" icon={MessageSquare} onClick={() => window.location.assign(`/inbox?conversation=${v}`)} /></div> : null) },
  ]

  return (
    <Page
      title="Catalog & orders"
      subtitle="Products your team can send in WhatsApp chats, and orders customers place and pay for there."
      actions={canManage ? (
        <>
          <Button variant="secondary" rounded="pill" disabled={busy} onClick={() => run(api.syncGrow, (r) => `Grow products: ${r.created} added, ${r.updated} updated`)}><RefreshCw className="mr-2 h-4 w-4" />Import from Grow</Button>
          <Button variant="secondary" rounded="pill" disabled={busy} onClick={() => run(api.pushCatalog, (r) => `${r.synced} product(s) marked as synced (${r.mode} mode)`)}><UploadCloud className="mr-2 h-4 w-4" />Sync to Meta</Button>
          <Button rounded="pill" onClick={() => setForm({ ...blank })}><Plus className="mr-2 h-4 w-4" />Add product</Button>
        </>
      ) : null}
    >
      <Notice tone="error">{form ? '' : err}</Notice>
      <Notice tone="success">{note}</Notice>
      <KpiRow>
        <KPICard title="Products" value={all.length} subtitle={`${all.filter((i) => i.active).length} visible`} />
        <KPICard title="Orders" value={orders.length} subtitle="Recent" />
        <KPICard title="Awaiting payment" value={orders.filter((o) => o.status === 'payment_pending').length} subtitle="Follow up" />
        <KPICard title="Paid" value={api.inr(paid.reduce((n, o) => n + (o.totalPaise || 0), 0))} subtitle={`${paid.length} order(s)`} />
      </KpiRow>
      <TabsWithActions
        variant="pill"
        tabs={[{ key: 'products', label: 'Products', badge: all.length }, { key: 'orders', label: 'Orders', badge: orders.length }, { key: 'settings', label: 'Settings' }]}
        activeTab={tab}
        onTabChange={setTab}
        showSearch={tab === 'products'}
        searchQuery={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search products"
        showAdd={Boolean(canManage) && tab === 'products'}
        onAddClick={() => setForm({ ...blank })}
        addTitle="Add product"
      />
      {tab === 'products' && (
        <DataTable columns={productColumns} rows={products} loading={items === null && !err} empty={<EmptyState title="No products yet" description={canManage ? 'Import your Grow products or add one by hand.' : 'A manager can add products.'} />} />
      )}
      {tab === 'orders' && <DataTable columns={orderColumns} rows={orders.slice(0, 20)} count={orders.length} empty={<EmptyState title="No orders yet" />} />}
      {tab === 'settings' && settings ? (
        <Card title="Catalog and payments" aria-label="Catalog and payment settings">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Meta catalog id" disabled={!canSettings} defaultValue={settings.catalogId || ''} onBlur={(e) => e.target.value !== (settings.catalogId || '') && run(() => api.saveSettings({ catalogId: e.target.value }), 'Saved')} placeholder="From Meta Commerce Manager" />
              <Input label="Payment link lasts (minutes)" disabled={!canSettings} type="number" min="15" defaultValue={settings.paymentExpiryMinutes} onBlur={(e) => Number(e.target.value) !== settings.paymentExpiryMinutes && run(() => api.saveSettings({ paymentExpiryMinutes: Number(e.target.value) }), 'Saved')} />
            </div>
            <Checkbox disabled={!canSettings} checked={settings.autoRequestPayment} onChange={(v) => run(() => api.saveSettings({ autoRequestPayment: v }), 'Saved')} label="Send a UPI payment request automatically when a customer places an order in WhatsApp" />
            <p className="text-xs text-ink-2">Payments run in <strong>{settings.mode}</strong> mode. Payment keys are added by your Webfudge admin on the server, never here.{!settings.catalogId ? ' Without a Meta catalog id, products go out as plain text lists.' : ''}</p>
          </div>
        </Card>
      ) : null}

      <Modal isOpen={Boolean(form)} onClose={() => setForm(null)} title={form?.id ? 'Edit product' : 'Add product'} size="lg">
        {form ? (
          <div className="space-y-4" aria-label="Product form">
            <Notice tone="error">{err}</Notice>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Name" value={form.name} onChange={put('name')} />
              <Input label="Product code" value={form.retailerId || ''} disabled={Boolean(form.id)} onChange={put('retailerId')} placeholder="Same as in your Meta catalog" />
              <Input label="Price (₹, before GST)" inputMode="decimal" value={form.price ?? ''} onChange={put('price')} />
              <Input label="GST %" inputMode="decimal" value={form.gstRate ?? ''} onChange={put('gstRate')} />
              <Input label="Image link (https)" containerClassName="sm:col-span-2" value={form.imageUrl || ''} onChange={put('imageUrl')} />
              <div className="sm:col-span-2"><Textarea label="Description" rows={2} value={form.description || ''} onChange={put('description')} /></div>
            </div>
            <div className="flex gap-2">
              <Button rounded="pill" disabled={busy || !form.name.trim()} onClick={save}>Save</Button>
              <Button variant="secondary" rounded="pill" onClick={() => setForm(null)}>Cancel</Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </Page>
  )
}
