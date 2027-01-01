'use client'

import { useEffect, useMemo, useState } from 'react'
import { Button, Input, Modal, SegmentedControl, SkeletonLoader, plural } from '@webfudge/ui'
import { Check, CreditCard, Minus, Plus, ShieldCheck } from 'lucide-react'
import { Notice, Status } from '../shared'
import { api, appName, formatDate, formatINR, SUPPORT_EMAIL } from '../../lib/saas'
import { payWithRazorpay } from '@webfudge/ui/utils/razorpay.js'

const KIND_LABEL = {
  new: 'New plan, starting today',
  seats: 'Extra people for the rest of this period',
  renewal: 'Renewal, starting when the current period ends',
}

/**
 * Choose plan, billing cycle and users for one app, see the price and pay with Razorpay.
 * `subscription` is the app's current state from /api/billing/organizations/:id.
 */
export default function PlanModal({ open, onClose, orgId, app, plans, subscription, memberCount, paymentsEnabled, onPaid }) {
  const paidPlans = useMemo(() => plans.filter((p) => p.code !== 'free'), [plans])
  const currentPaid = subscription && !['trial', 'free'].includes(subscription.planCode) ? subscription : null
  const [planCode, setPlanCode] = useState(currentPaid?.planCode || paidPlans.find((p) => p.isPopular)?.code || paidPlans[0]?.code)
  const [cycle, setCycle] = useState(currentPaid?.billingCycle || 'monthly')
  const [users, setUsers] = useState(Math.max(memberCount, currentPaid?.users || 0, 1))
  const [quote, setQuote] = useState(null)
  const [quoteError, setQuoteError] = useState('')
  const [quoting, setQuoting] = useState(false)
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)

  useEffect(() => {
    if (!open) return
    setDone(null)
    setError('')
  }, [open])

  useEffect(() => {
    if (!open || !planCode) return
    let cancelled = false
    setQuoting(true)
    const t = setTimeout(async () => {
      try {
        const { quote: q } = await api('/api/billing/quote', { method: 'POST', body: { organizationId: orgId, app: app.slug, plan: planCode, cycle, users } })
        if (!cancelled) {
          setQuote(q)
          setQuoteError('')
        }
      } catch (e) {
        if (!cancelled) {
          setQuote(null)
          setQuoteError(e.message)
        }
      } finally {
        if (!cancelled) setQuoting(false)
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [open, orgId, app.slug, planCode, cycle, users])

  const pay = async () => {
    setPaying(true)
    setError('')
    try {
      const order = await api('/api/billing/checkout', { method: 'POST', body: { organizationId: orgId, app: app.slug, plan: planCode, cycle, users } })
      const response = await payWithRazorpay(order)
      if (!response) {
        setPaying(false)
        return
      }
      const result = await api('/api/billing/verify', { method: 'POST', body: response })
      setDone(result.payment)
      onPaid?.()
    } catch (e) {
      setError(e.code === 'PAYMENTS_DISABLED' ? `${e.message} Write to ${SUPPORT_EMAIL}.` : e.message)
    } finally {
      setPaying(false)
    }
  }

  const name = appName(app.slug, app.name)
  const selected = paidPlans.find((p) => p.code === planCode)
  const flat = Number(selected?.flatPriceMonthly) > 0 // flat org price: no per-user choice
  const minUsers = Math.max(memberCount, 1)
  const unit = app.slug === 'people' ? 'employee' : 'user' // Fudge People is billed per employee record
  const counted = app.slug === 'people' ? 'employee' : 'member'

  if (done) {
    return (
      <Modal isOpen={open} onClose={onClose} title="Payment received" icon={Check} size="sm">
        <p className="text-sm text-ink-2">Thank you. {name} is on the {selected?.name} plan, and invoice {done.invoiceNumber} is in your payments.</p>
        <Modal.Footer>
          <Button as="a" href={`/billing/invoices/${done.id}`} variant="secondary" rounded="pill">View invoice</Button>
          <Button rounded="pill" onClick={onClose}>Done</Button>
        </Modal.Footer>
      </Modal>
    )
  }

  const line = 'flex justify-between gap-4'
  return (
    <Modal isOpen={open} onClose={() => !paying && onClose()} title={`Choose a plan for ${name}`} icon={CreditCard} size="xl">
      <div className="space-y-5">
        <SegmentedControl
          aria-label="Billing period"
          value={cycle}
          onChange={setCycle}
          options={[
            { value: 'monthly', label: 'Monthly' },
            { value: 'annual', label: 'Yearly, save 15%' },
          ]}
        />

        <div role="radiogroup" aria-label="Plan" className={`grid gap-3 ${paidPlans.length > 2 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
          {paidPlans.map((p) => {
            const isFlat = Number(p.flatPriceMonthly) > 0
            const base = isFlat ? p.flatPriceMonthly : p.pricePerUserMonthly
            const monthly = cycle === 'annual' ? base * (1 - p.yearlyDiscountPercent / 100) : base
            const on = p.code === planCode
            return (
              <button
                key={p.code}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPlanCode(p.code)}
                className={`fudge-press flex flex-col rounded-card p-5 text-left ring-1 transition-colors ${on ? 'bg-white ring-2 ring-accent' : 'bg-white ring-line hover:bg-canvas'}`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink">{p.name}</span>
                  {p.isPopular ? <Status>Popular</Status> : null}
                </span>
                <span className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-ink">{formatINR(monthly)}</span>
                <span className="text-xs text-ink-2">{isFlat ? `a month, for ${p.maxUsers} agents` : `per ${unit} a month`}{cycle === 'annual' ? ', paid yearly' : ''}</span>
                <span className="mt-4 space-y-1.5">
                  {p.features.slice(0, 4).map((f) => (
                    <span key={f} className="flex gap-1.5 text-[13px] text-ink-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sage-ink" aria-hidden="true" />
                      {f}
                    </span>
                  ))}
                </span>
              </button>
            )
          })}
        </div>

        {flat ? (
          <div className="rounded-card bg-canvas p-5">
            <p className="text-sm font-semibold text-ink">{selected.maxUsers} agents included</p>
            <p className="text-[13px] text-ink-2">One price for the whole organization. You have {plural(memberCount, 'member')}.</p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-card bg-canvas p-5">
            <div>
              <p id="users-label" className="text-sm font-semibold text-ink">How many {unit}s?</p>
              <p className="text-[13px] text-ink-2">You have {plural(memberCount, counted)}, so choose at least that many.</p>
            </div>
            <div className="flex items-center gap-2" role="group" aria-labelledby="users-label">
              <Button variant="secondary" rounded="pill" className="!w-10 !px-0" aria-label={`Fewer ${unit}s`} disabled={users <= minUsers} onClick={() => setUsers((u) => Math.max(minUsers, u - 1))}><Minus className="h-4 w-4" aria-hidden /></Button>
              <Input
                aria-label={`Number of ${unit}s`}
                inputMode="numeric"
                value={users}
                onChange={(e) => setUsers(Math.max(1, Math.min(10000, Number(e.target.value.replace(/\D/g, '')) || 1)))}
                containerClassName="w-20"
                className="text-center text-sm font-semibold tabular-nums"
              />
              <Button variant="secondary" rounded="pill" className="!w-10 !px-0" aria-label={`More ${unit}s`} onClick={() => setUsers((u) => u + 1)}><Plus className="h-4 w-4" aria-hidden /></Button>
            </div>
          </div>
        )}

        <div aria-live="polite">
          {quoteError ? <Notice error={quoteError} /> : !quote ? (quoting ? <SkeletonLoader lines={3} /> : null) : (
            <dl className={`space-y-2 px-1 text-sm tabular-nums transition-opacity ${quoting ? 'opacity-50' : ''}`}>
              <div className={`${line} text-[13px] text-ink-2`}><dt>{KIND_LABEL[quote.kind]}</dt><dd>{formatDate(quote.periodStart)} to {formatDate(quote.periodEnd)}</dd></div>
              <div className={line}><dt>{quote.description}</dt><dd>{formatINR(quote.subtotal, { decimals: 2 })}</dd></div>
              {quote.credit > 0 ? <div className={`${line} text-sage-ink`}><dt>Unused time on your current plan</dt><dd>−{formatINR(quote.credit, { decimals: 2 })}</dd></div> : null}
              <div className={`${line} text-ink-2`}><dt>GST ({Math.round(quote.taxRate * 100)}%)</dt><dd>{formatINR(quote.tax, { decimals: 2 })}</dd></div>
              <div className={`${line} border-t border-line pt-3 text-base font-semibold text-ink`}><dt>To pay today</dt><dd>{formatINR(quote.total, { decimals: 2 })}</dd></div>
            </dl>
          )}
        </div>

        <Notice error={error} />
        {!paymentsEnabled ? (
          <Notice>Online payment is not open yet. Write to <a className="font-semibold underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> and we will start this plan for you.</Notice>
        ) : null}
      </div>

      <Modal.Footer className="flex-wrap">
        <p className="flex items-center gap-1.5 text-xs text-ink-2 sm:mr-auto"><ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" /> Paid safely with Razorpay: UPI, cards or netbanking</p>
        <Button variant="secondary" rounded="pill" onClick={onClose} disabled={paying}>Cancel</Button>
        <Button rounded="pill" onClick={pay} loading={paying} disabled={!quote || !paymentsEnabled || quote.amountPaise < 100}>{quote ? `Pay ${formatINR(quote.total, { decimals: 2 })}` : 'Pay'}</Button>
      </Modal.Footer>
    </Modal>
  )
}
