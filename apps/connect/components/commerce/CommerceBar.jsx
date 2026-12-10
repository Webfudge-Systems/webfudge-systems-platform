'use client'

import { useCallback, useEffect, useState } from 'react'
import { ShoppingBag } from 'lucide-react'
import * as api from '../../lib/commerceApi'

const btn = 'rounded-md px-2.5 py-1 text-xs font-medium'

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
      <button onClick={() => setOpen(!open)} aria-expanded={open} className={`${btn} flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 dark:border-neutral-700 dark:hover:bg-neutral-800`}><ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />Products &amp; payment</button>
      {open ? (
        <div className="mt-1.5 space-y-2 rounded-lg border border-gray-200 p-3 text-xs dark:border-neutral-700">
          <div className="flex gap-1" role="tablist" aria-label="Products and payment">
            {[['products', 'Send products'], ['cart', 'Build cart'], ['orders', `Orders (${orders.length})`]].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`${btn} ${tab === k ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800'}`}>{l}</button>
            ))}
          </div>
          {err ? <p role="alert" className="rounded bg-red-50 px-2 py-1 text-red-700 dark:bg-red-950 dark:text-red-300">{err}</p> : null}
          {note ? <p role="status" className="rounded bg-emerald-50 px-2 py-1 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{note}</p> : null}

          {tab !== 'orders' && !items.length ? <p className="text-gray-500">No products yet. A manager can add them under Catalog &amp; orders.</p> : null}
          {tab === 'products' && items.length ? (
            <>
              <ul className="max-h-40 space-y-1 overflow-y-auto">
                {items.map((i) => (
                  <li key={i.id}><label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(pick[i.retailerId])} onChange={(e) => setPick({ ...pick, [i.retailerId]: e.target.checked })} /><span className="flex-1 truncate">{i.name}</span><span className="tabular-nums text-gray-500">{api.inr(i.pricePaise)}</span></label></li>
                ))}
              </ul>
              <button disabled={busy || !chosen.length} onClick={() => run(async () => { await api.sendProducts(conv.id, chosen); setPick({}) }, chosen.length > 1 ? 'Product list sent' : 'Product sent')} className={`${btn} bg-emerald-600 text-white disabled:opacity-40`}>Send {chosen.length > 1 ? `${chosen.length} products` : 'product'}</button>
            </>
          ) : null}
          {tab === 'cart' && items.length ? (
            <>
              <ul className="max-h-40 space-y-1 overflow-y-auto">
                {items.map((i) => (
                  <li key={i.id} className="flex items-center gap-2"><span className="flex-1 truncate">{i.name}</span><span className="tabular-nums text-gray-500">{api.inr(i.pricePaise)}</span>
                    <input aria-label={`Quantity of ${i.name}`} type="number" min="0" max="999" value={qty[i.retailerId] ?? ''} onChange={(e) => setQty({ ...qty, [i.retailerId]: e.target.value })} className="w-14 rounded border border-gray-300 px-1 py-0.5 dark:border-neutral-700 dark:bg-neutral-900" /></li>
                ))}
              </ul>
              <p className="tabular-nums text-gray-600 dark:text-neutral-300">Subtotal {api.inr(total.subtotalPaise)} + GST {api.inr(total.taxPaise)} = <strong>{api.inr(total.totalPaise)}</strong></p>
              <button disabled={busy || !cartLines.length} onClick={() => run(async () => { await api.createOrder({ conversationId: conv.id, items: cartLines }); setQty({}); setTab('orders') }, 'Order created. Send the summary or a payment request next.')} className={`${btn} bg-emerald-600 text-white disabled:opacity-40`}>Create order</button>
            </>
          ) : null}
          {tab === 'orders' ? (
            !orders.length ? <p className="text-gray-500">No orders in this chat yet.</p> : (
              <ul className="space-y-2">
                {orders.map((o) => (
                  <li key={o.id} className="rounded border border-gray-200 p-2 dark:border-neutral-700" data-order-status={o.status}>
                    <p className="flex items-center gap-2"><strong>#{o.id}</strong><span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${api.ORDER_STATUS[o.status]?.[1]}`}>{api.ORDER_STATUS[o.status]?.[0] || o.status}</span><span className="ml-auto tabular-nums">{api.inr(o.totalPaise)}</span></p>
                    <p className="truncate text-gray-500">{o.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</p>
                    {o.status !== 'paid' && o.status !== 'cancelled' ? (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <button disabled={busy} onClick={() => run(() => api.sendSummary(o.id), 'Order summary sent')} className={`${btn} border border-gray-300 dark:border-neutral-700`}>Send summary</button>
                        <button disabled={busy} onClick={() => run(() => api.requestPayment(o.id), 'UPI payment request sent')} className={`${btn} bg-emerald-600 text-white`}>{o.status === 'payment_pending' ? 'Resend payment request' : 'Request UPI payment'}</button>
                        <button disabled={busy} onClick={() => run(() => api.cancelOrder(o.id), 'Order cancelled')} className={`${btn} text-red-600`}>Cancel</button>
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
