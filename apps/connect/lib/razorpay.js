// Razorpay Checkout loader for the wallet top-up (same flow as the Accounts billing page).
const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js'
let loading = null

function load() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay)
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = Object.assign(document.createElement('script'), { src: SCRIPT, async: true })
      s.onload = () => resolve(window.Razorpay)
      s.onerror = () => { loading = null; reject(new Error('Could not load the payment window. Check your connection and try again.')) }
      document.body.appendChild(s)
    })
  }
  return loading
}

/** Resolves with Razorpay's response, or null if the window is closed. Rejects when the payment fails. */
export async function payWithRazorpay(order) {
  const Razorpay = await load()
  return new Promise((resolve, reject) => {
    const c = new Razorpay({
      key: order.keyId, amount: order.amount, currency: order.currency, name: order.name, description: order.description,
      order_id: order.orderId, prefill: order.prefill, notes: order.notes, theme: { color: '#059669' },
      handler: resolve, modal: { ondismiss: () => resolve(null), confirm_close: true },
    })
    c.on('payment.failed', (r) => reject(new Error(r?.error?.description || 'The payment did not go through. You have not been charged.')))
    c.open()
  })
}
