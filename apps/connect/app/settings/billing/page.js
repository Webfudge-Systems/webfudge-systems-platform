'use client'

import { SelectField, Input, Button, FormSkeleton } from '@webfudge/ui'
import { useCallback, useEffect, useState } from 'react'
import { Wallet, Users, Download, ExternalLink } from 'lucide-react'
import { getAppUrl } from '@webfudge/utils'
import { api, API_BASE, authHeaders } from '../../../lib/api'
import { connectCan } from '../../../lib/roles'
import { useConnectRole } from '../../../lib/useConnectRole'
import { payWithRazorpay } from '@webfudge/ui/utils/razorpay.js'

const card = 'rounded-card bg-white p-5 shadow-card'
const inr = (paise, d = 2) => `₹${((paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })}`
const STATE = {
  ok: ['Healthy', 'bg-sage text-sage-ink'],
  low: ['Low balance', 'bg-sand-soft text-sand-ink'],
  empty: ['Empty: campaigns are paused', 'bg-rose-soft text-rose-ink'],
}
const TYPE_LABEL = { topup: 'Top-up', charge: 'Message', refund: 'Refund', adjustment: 'Adjustment' }
const monthNow = () => new Date().toISOString().slice(0, 7)

export default function BillingPage() {
  const { role } = useConnectRole()
  const [ov, setOv] = useState(null)
  const [tx, setTx] = useState(null)
  const [page, setPage] = useState(1)
  const [type, setType] = useState('')
  const [month, setMonth] = useState(monthNow())
  const [statement, setStatement] = useState(null)
  const [amount, setAmount] = useState('1000')
  const [threshold, setThreshold] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const flash = (text, error = false) => setMsg({ text, error })
  const run = async (fn) => {
    setBusy(true); setMsg(null)
    try { await fn() } catch (e) { flash(e.message, true) } finally { setBusy(false) }
  }
  const loadOverview = useCallback(async () => {
    const o = await api('/connect-billing/overview')
    setOv(o)
    setThreshold(String((o.wallet.thresholdsPaise || []).find((t) => t > 0) / 100 || 500))
  }, [])
  const loadTx = useCallback(async () => {
    setTx(await api(`/connect-billing/transactions?page=${page}&pageSize=10${type ? `&type=${type}` : ''}`))
  }, [page, type])
  const allowed = role && connectCan(role, 'settings')

  useEffect(() => { if (allowed) loadOverview().catch((e) => flash(e.message, true)) }, [allowed, loadOverview])
  useEffect(() => { if (allowed) loadTx().catch((e) => flash(e.message, true)) }, [allowed, loadTx])
  useEffect(() => { if (allowed) api(`/connect-billing/statement?month=${month}`).then(setStatement).catch((e) => flash(e.message, true)) }, [allowed, month])

  if (!role) return null
  if (!allowed) return <p className="text-sm text-ink-2">Only organization Admins and Owners can see billing and the wallet.</p>
  if (!ov) return msg?.error ? <p className="text-sm text-ink-2">{msg.text}</p> : <FormSkeleton card label="Loading billing" />

  const { plan, seats, wallet, rates, payments } = ov
  const accountsBilling = `${getAppUrl('accounts')}/billing?app=connect`
  const [stateLabel, stateCls] = STATE[wallet.state] || STATE.ok
  const rupees = Number(amount)
  const amountPaise = Math.round(rupees * 100)
  const gst = Math.round(amountPaise * wallet.gstRate)

  const topUp = () => run(async () => {
    const order = await api('/connect-billing/topups', { method: 'POST', body: { amountPaise } })
    const res = await payWithRazorpay(order)
    if (!res) return flash('Payment window closed. You have not been charged.')
    const done = await api('/connect-billing/topups/verify', { method: 'POST', body: res })
    flash(`Wallet topped up. Invoice ${done.invoiceNumber}.`)
    await Promise.all([loadOverview(), loadTx()])
  })
  const saveThreshold = () => run(async () => {
    const paise = Math.round(Number(threshold) * 100)
    await api('/connect-billing/settings', { method: 'PUT', body: { thresholdsPaise: [paise, 0] } })
    flash('Low-balance alert saved')
    await loadOverview()
  })
  const csv = () => run(async () => {
    const res = await fetch(`${API_BASE}/api/connect-billing/statement?month=${month}&format=csv`, { headers: authHeaders() })
    if (!res.ok) throw new Error('Could not export the statement')
    const url = URL.createObjectURL(await res.blob())
    Object.assign(document.createElement('a'), { href: url, download: `connect-wallet-${month}.csv` }).click()
    URL.revokeObjectURL(url)
  })

  return (
    <div className="space-y-5">
      <p className="text-sm text-ink-2">Your plan, agent seats and prepaid WhatsApp balance.</p>
      {msg && <p role="status" className={`rounded-ctl px-3 py-2 text-sm ${msg.error ? 'bg-rose-soft text-rose-ink' : 'bg-sage text-sage-ink'}`}>{msg.text}</p>}

      <div className="grid gap-6 md:grid-cols-2">
        <section className={card} aria-labelledby="plan-h">
          <h2 id="plan-h" className="flex items-center gap-2 font-medium"><Users className="h-4 w-4" aria-hidden="true" />Plan and agents</h2>
          <p className="mt-3 text-2xl font-semibold">{plan?.status === 'trial' ? 'Trial' : plan?.name || 'No plan'}</p>
          <p className="text-sm text-ink-2">
            {plan?.status === 'trial' ? 'Choose a plan before the trial ends to keep your inbox.' : plan?.periodEnd ? `Renews ${new Date(plan.periodEnd).toLocaleDateString('en-IN')}` : ''}
          </p>
          <p className="mt-4 text-sm font-medium">Agent seats</p>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-canvas-2" role="progressbar" aria-valuenow={seats.used} aria-valuemin={0} aria-valuemax={seats.limit || seats.used}>
            <div className="h-full bg-accent" style={{ width: `${seats.limit ? Math.min(100, ((seats.used + seats.pending) / seats.limit) * 100) : 20}%` }} />
          </div>
          <p className="mt-1 text-sm text-ink-2">
            {seats.limit ? `${seats.used} of ${seats.limit} agents${seats.pending ? ` + ${seats.pending} invited` : ''}` : `${seats.used} agents (no limit during the trial)`}
          </p>
          <p className="mt-1 text-sm text-ink-2">Chatbots allowed: {ov.limits.chatbots ?? 'unlimited'}</p>
          <a href={accountsBilling} className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-[13px] font-medium text-white hover:bg-orange-600">
            {plan?.status === 'trial' ? 'Choose a plan' : 'Change plan'} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </section>

        <section className={card} aria-labelledby="wallet-h">
          <h2 id="wallet-h" className="font-medium">WhatsApp wallet</h2>
          <p className="mt-3 text-3xl font-semibold tabular-nums">{inr(wallet.balancePaise)}</p>
          <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${stateCls}`}>{stateLabel}</span>
          <label htmlFor="topup" className="mt-4 block text-sm font-medium">Top up (₹, {inr(wallet.minPaise, 0)} to {inr(wallet.maxPaise, 0)})</label>
          <div className="mt-1 flex gap-2">
            <Input id="topup" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))} />
            <Button onClick={topUp} disabled={busy || !payments.enabled || amountPaise < wallet.minPaise || amountPaise > wallet.maxPaise} rounded="pill" className="shrink-0">Pay</Button>
          </div>
          <p className="mt-1 text-xs text-ink-2">
            {amountPaise >= wallet.minPaise ? `Wallet credit ${inr(amountPaise)} + GST ${inr(gst)} = ${inr(amountPaise + gst)}. ` : ''}
            {payments.enabled ? `GST invoice per top-up.${payments.testMode ? ' Test mode: no real money moves.' : ''}` : 'Online payments are not switched on yet.'}
          </p>
          <label htmlFor="thr" className="mt-4 block text-sm font-medium">Alert Admins when the balance falls below (₹)</label>
          <div className="mt-1 flex gap-2">
            <Input id="thr" inputMode="numeric" value={threshold} onChange={(e) => setThreshold(e.target.value.replace(/[^\d]/g, ''))} />
            <Button onClick={saveThreshold} disabled={busy || threshold === ''} variant="secondary" rounded="pill" className="shrink-0">Save</Button>
          </div>
          <p className="mt-1 text-xs text-ink-2">One alert per drop, plus one at ₹0. Alerts re-arm after a top-up.</p>
        </section>
      </div>

      <section className={card} aria-labelledby="rates-h">
        <h2 id="rates-h" className="font-medium">Message prices (estimate)</h2>
        <p className="mt-1 text-xs text-sand-ink">{rates.note}</p>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          {Object.entries(rates.perMessagePaise).map(([k, v]) => (
            <div key={k} className="rounded-ctl bg-canvas p-3"><dt className="capitalize text-ink-2">{k}</dt><dd className="font-medium tabular-nums">{v === 0 ? 'Free' : `${inr(v)} / msg`}</dd></div>
          ))}
        </dl>
      </section>

      <section className={card} aria-labelledby="usage-h">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="usage-h" className="font-medium">Usage statement</h2>
          <div className="flex items-center gap-2">
            <Input type="month" aria-label="Month" containerClassName="w-auto" value={month} max={monthNow()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
            <Button onClick={csv} disabled={busy} variant="secondary" rounded="pill" size="sm"><Download className="h-4 w-4" aria-hidden="true" />CSV</Button>
          </div>
        </div>
        {statement && (
          <>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-ink-2"><tr><th className="py-1 pr-4 font-medium">Category</th><th className="py-1 pr-4 text-right font-medium">Messages</th><th className="py-1 text-right font-medium">Spent</th></tr></thead>
                <tbody>
                  {statement.categories.length === 0 && <tr><td colSpan={3} className="py-2 text-ink-2">No messages charged this month.</td></tr>}
                  {statement.categories.map((c) => <tr key={c.category} className="border-t border-line"><td className="py-1.5 pr-4 capitalize">{c.category}</td><td className="py-1.5 pr-4 text-right tabular-nums">{c.messages}</td><td className="py-1.5 text-right tabular-nums">{inr(c.amountPaise)}</td></tr>)}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-sm text-ink-2">Topped up {inr(statement.totals.topupPaise)} · spent {inr(statement.totals.chargePaise)} · closing balance {inr(statement.closingPaise)}</p>
          </>
        )}
      </section>

      <section className={card} aria-labelledby="tx-h">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="tx-h" className="font-medium">Transactions</h2>
          <SelectField aria-label="Type" containerClassName="w-auto" value={type} onChange={(e) => { setType(e.target.value); setPage(1) }}>
            <option value="">All types</option>
            {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </SelectField>
        </div>
        <ul className="mt-3 divide-y divide-line">
          {tx?.items.length === 0 && <li className="py-2 text-sm text-ink-2">Nothing yet.</li>}
          {tx?.items.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span className="min-w-0">
                <span className="font-medium">{TYPE_LABEL[t.type]}{t.category ? ` · ${t.category}` : ''}</span>
                <span className="block truncate text-xs text-ink-2">{new Date(t.createdAt).toLocaleString('en-IN')}{t.reason ? ` · ${t.reason}` : ''}</span>
                {t.metadata?.paymentId && (
                  <a className="text-xs text-sage-ink underline" href={`${getAppUrl('accounts')}/billing/invoices/${t.metadata.paymentId}`}>GST invoice {t.metadata.invoiceNumber}</a>
                )}
              </span>
              <span className="text-right tabular-nums"><span className={t.amountPaise < 0 ? '' : 'text-sage-ink'}>{t.amountPaise < 0 ? '−' : '+'}{inr(Math.abs(t.amountPaise))}</span><span className="block text-xs text-ink-2">bal {inr(t.balanceAfterPaise)}</span></span>
            </li>
          ))}
        </ul>
        {tx && tx.pagination.pageCount > 1 && (
          <div className="mt-3 flex items-center justify-between text-sm">
            <Button variant="secondary" rounded="pill" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span className="text-ink-2">Page {page} of {tx.pagination.pageCount}</span>
            <Button variant="secondary" rounded="pill" disabled={page >= tx.pagination.pageCount} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        )}
      </section>
    </div>
  )
}
