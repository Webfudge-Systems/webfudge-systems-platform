import test from 'node:test'
import assert from 'node:assert/strict'
import { connectRoleFor, connectCan } from '../lib/roles.js'

test('org roles map onto Connect roles', () => {
  assert.equal(connectRoleFor({ code: 'admin' }, { isOwner: true }), 'owner')
  assert.equal(connectRoleFor({ code: 'acme-admin' }), 'admin')
  assert.equal(connectRoleFor({ name: 'Manager' }), 'manager')
  assert.equal(connectRoleFor({ code: 'member' }), 'agent')
  assert.equal(connectRoleFor(undefined), 'agent')
})

test('areas need a minimum role', () => {
  assert.equal(connectCan('agent', 'inbox'), true)
  assert.equal(connectCan('agent', 'campaigns'), false)
  assert.equal(connectCan('admin', 'settings'), true)
  assert.equal(connectCan('admin', 'billing'), false)
  assert.equal(connectCan('owner', 'billing'), true)
})
