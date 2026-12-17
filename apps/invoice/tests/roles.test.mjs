import test from 'node:test'
import assert from 'node:assert/strict'
import { invoiceRoleFor, invoiceCan } from '../lib/roles.js'

test('org roles map onto Invoice roles', () => {
  assert.equal(invoiceRoleFor({ code: 'admin' }, { isOwner: true }), 'owner')
  assert.equal(invoiceRoleFor({ code: 'acme-admin' }), 'admin')
  assert.equal(invoiceRoleFor({ name: 'Manager' }), 'manager')
  assert.equal(invoiceRoleFor({ code: 'member' }), 'member')
  assert.equal(invoiceRoleFor(undefined), 'member')
})

test('areas need a minimum role', () => {
  assert.equal(invoiceCan('member', 'invoices'), true)
  assert.equal(invoiceCan('member', 'reports'), false)
  assert.equal(invoiceCan('manager', 'payments'), true)
  assert.equal(invoiceCan('admin', 'settings'), true)
  assert.equal(invoiceCan('admin', 'billing'), false)
  assert.equal(invoiceCan('owner', 'billing'), true)
})
