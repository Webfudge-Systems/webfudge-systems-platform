// Pure helpers for the commerce UI (C16): no network, unit tested.
/** Paise -> "₹1,416" / "₹250.50". */
export const inr = (paise) => `₹${((Number(paise) || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: Number(paise) % 100 ? 2 : 0, maximumFractionDigits: 2 })}`

export const ORDER_STATUS = {
  cart: ['Cart', 'bg-canvas text-ink-2'],
  placed: ['Placed', 'bg-sky-100 text-sky-800'],
  payment_pending: ['Awaiting payment', 'bg-sand-soft text-sand-ink'],
  paid: ['Paid', 'bg-sage text-sage-ink'],
  failed: ['Payment failed', 'bg-rose-soft text-rose-ink'],
  cancelled: ['Cancelled', 'bg-canvas-2 text-ink-2'],
}

/** Cart line total preview for the composer (server re-prices authoritatively). */
export function previewTotal(items, qty) {
  let sub = 0
  let tax = 0
  for (const i of items) {
    const n = Number(qty[i.retailerId]) || 0
    if (n < 1) continue
    sub += i.pricePaise * n
    tax += Math.round((i.pricePaise * n * (Number(i.gstRate) || 0)) / 100)
  }
  return { subtotalPaise: sub, taxPaise: tax, totalPaise: sub + tax }
}
