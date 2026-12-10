import test from 'node:test'
import assert from 'node:assert/strict'
import { inr, previewTotal, ORDER_STATUS } from '../lib/commerce.js'

test('inr formats paise, dropping .00', () => {
  assert.equal(inr(141600), '₹1,416')
  assert.equal(inr(25050), '₹250.50')
  assert.equal(inr(0), '₹0')
  assert.equal(inr(undefined), '₹0')
})

test('previewTotal prices selected lines with GST like the server', () => {
  const items = [{ retailerId: 'A', pricePaise: 120000, gstRate: 18 }, { retailerId: 'B', pricePaise: 25050, gstRate: 12 }]
  assert.deepEqual(previewTotal(items, { A: '1' }), { subtotalPaise: 120000, taxPaise: 21600, totalPaise: 141600 })
  assert.deepEqual(previewTotal(items, { B: 2, A: 0 }), { subtotalPaise: 50100, taxPaise: 6012, totalPaise: 56112 })
  assert.deepEqual(previewTotal(items, {}), { subtotalPaise: 0, taxPaise: 0, totalPaise: 0 })
})

test('every order status has a label', () => {
  for (const s of ['cart', 'placed', 'payment_pending', 'paid', 'failed', 'cancelled']) assert.ok(ORDER_STATUS[s][0])
})
