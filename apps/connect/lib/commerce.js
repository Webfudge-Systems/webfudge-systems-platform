// Pure helpers for the commerce UI (C16): no network, unit tested.
/** Paise -> "₹1,416" / "₹250.50". */
export const inr = (paise) => `₹${((Number(paise) || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: Number(paise) % 100 ? 2 : 0, maximumFractionDigits: 2 })}`

export const ORDER_STATUS = {
  cart: ['Cart', 'bg-gray-100 text-gray-700 dark:bg-neutral-800 dark:text-neutral-300'],
  placed: ['Placed', 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'],
  payment_pending: ['Awaiting payment', 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'],
  paid: ['Paid', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'],
  failed: ['Payment failed', 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'],
  cancelled: ['Cancelled', 'bg-gray-200 text-gray-600 dark:bg-neutral-800 dark:text-neutral-400'],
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
