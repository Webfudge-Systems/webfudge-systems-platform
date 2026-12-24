'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button, Input } from '@webfudge/ui'
import { ShoppingBag } from 'lucide-react'
import * as api from '../../lib/commerceApi'

const btn = 'rounded-ctl px-2.5 py-1 text-xs font-medium'

/** Inbox thread actions for WhatsApp chats (C16): send products, build a cart, send the summary, request UPI payment. */
export default function CommerceBar({ conv, refreshKey }) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState('products')
  const [items, setItems] = useState([])
  const [pick, setPick] = useState({})
  const [qty, setQty] = useState({})
  const [orders, setOrders] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')

  const reload = useCallback(() => api.listOrders({ conversationId: conv.id }).then(setOrders).catch(() => {}), [conv.id])
  useEffect(() => { if (open) { api.listCatalog().then((r) => setItems(r.filter((i) => i.active))).catch((e) => setErr(e.message)); reload() } }, [open, reload, refreshKey])
  useEffect(() => { setPick({}); setQty({}); setErr(''); setNote('') }, [conv.id])
  if (conv?.channel?.type !== 'whatsapp') return null

  const run = async (fn, ok) => {
    setBusy(true); setErr(''); setNote('')
    try { await fn(); setNote(ok); await reload() } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const chosen = Object.keys(pick).filter((k) => pick[k])
  const cartLines = items.filter((i) => Number(qty[i.retailerId]) > 0).map((i) => ({ retailerId: i.retailerId, quantity: Number(qty[i.retailerId]) }))
  const total = api.previewTotal(items, qty)

  return (
    <div className="mb-1.5" data-testid="commerce-bar">
      <Button onClick={() => setOpen(!open)} aria-expanded={open} variant="secondary" rounded="pill" size="sm"><ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />Products &amp; payment</Button>
      {open ? (
        <div className="mt-1.5 space-y-2 rounded-ctl border border-line p-3 text-xs">
          <div className="flex gap-1" role="tablist" aria-label="Products and payment">
            {[['products', 'Send products'], ['cart', 'Build cart'], ['orders', `Orders (${orders.length})`]].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`${btn} ${tab === k ? 'bg-sage text-sage-ink' : 'text-ink-2 hover:bg-canvas'}`}>{l}</button>
            ))}
          </div>
          {err ? <p role="alert" className="rounded bg-rose-soft px-2 py-1 text-rose-ink">{err}</p> : null}
          {note ? <p role="status" className="rounded bg-sage px-2 py-1 text-sage-ink">{note}</p> : null}

          {tab !== 'orders' && !items.length ? <p className="text-ink-2">No products yet. A manager can add them under Catalog &amp; orders.</p> : null}
          {tab === 'products' && items.length ? (
            <>
              <ul className="max-h-40 space-y-1 overflow-y-auto">
                {items.map((i) => (
                  <li key={i.id}><label className="flex items-center gap-2"><input className="h-4 w-4 shrink-0 accent-accent" type="checkbox" checked={Boolean(pick[i.retailerId])} onChange={(e) => setPick({ ...pick, [i.retailerId]: e.target.checked })} /><span className="flex-1 truncate">{i.name}</span><span className="tabular-nums text-ink-2">{api.inr(i.pricePaise)}</span></label></li>
                ))}
              </ul>
              <Button disabled={busy || !chosen.length} onClick={() => run(async () => { await api.sendProducts(conv.id, chosen); setPick({}) }, chosen.length > 1 ? 'Product list sent' : 'Product sent')} rounded="pill">Send {chosen.length > 1 ? `${chosen.length} products` : 'product'}</Button>
            </>
          ) : null}
          {tab === 'cart' && items.length ? (
            <>
              <ul className="max-h-40 space-y-1 overflow-y-auto">
                {items.map((i) => (
                  <li key={i.id} className="flex items-center gap-2"><span className="flex-1 truncate">{i.name}</span><span className="tabular-nums text-ink-2">{api.inr(i.pricePaise)}</span>
                    <Input aria-label={`Quantity of ${i.name}`} type="number" min="0" max="999" value={qty[i.retailerId] ?? ''} onChange={(e) => setQty({ ...qty, [i.retailerId]: e.target.value })} /></li>
                ))}
              </ul>
              <p className="tabular-nums text-ink-2">Subtotal {api.inr(total.subtotalPaise)} + GST {api.inr(total.taxPaise)} = <strong>{api.inr(total.totalPaise)}</strong></p>
              <Button disabled={busy || !cartLines.length} onClick={() => run(async () => { await api.createOrder({ conversationId: conv.id, items: cartLines }); setQty({}); setTab('orders') }, 'Order created. Send the summary or a payment request next.')} rounded="pill">Create order</Button>
            </>
          ) : null}
          {tab === 'orders' ? (
            !orders.length ? <p className="text-ink-2">No orders in this chat yet.</p> : (
              <ul className="space-y-2">
                {orders.map((o) => (
                  <li key={o.id} className="rounded border border-line p-2" data-order-status={o.status}>
                    <p className="flex items-center gap-2"><strong>#{o.id}</strong><span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${api.ORDER_STATUS[o.status]?.[1]}`}>{api.ORDER_STATUS[o.status]?.[0] || o.status}</span><span className="ml-auto tabular-nums">{api.inr(o.totalPaise)}</span></p>
                    <p className="truncate text-ink-2">{o.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</p>
                    {o.status !== 'paid' && o.status !== 'cancelled' ? (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <Button disabled={busy} onClick={() => run(() => api.sendSummary(o.id), 'Order summary sent')} variant="secondary" rounded="pill">Send summary</Button>
                        <Button disabled={busy} onClick={() => run(() => api.requestPayment(o.id), 'UPI payment request sent')} rounded="pill">{o.status === 'payment_pending' ? 'Resend payment request' : 'Request UPI payment'}</Button>
                        <Button disabled={busy} onClick={() => run(() => api.cancelOrder(o.id), 'Order cancelled')} variant="secondary" rounded="pill" className="!text-rose-ink">Cancel</Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
