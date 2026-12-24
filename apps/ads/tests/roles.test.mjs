import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { adsRoleFor, adsCan, ADS_ROLES, AREA_MIN_ROLE } from '../lib/roles.js'

const backend = createRequire(import.meta.url)('../../backend/src/utils/ads/roles.js')

test('org roles map onto Ads roles', () => {
  assert.equal(adsRoleFor({ code: 'admin' }, { isOwner: true }), 'owner')
  assert.equal(adsRoleFor({ code: 'acme-admin' }), 'admin')
  assert.equal(adsRoleFor({ name: 'Manager' }), 'manager')
  assert.equal(adsRoleFor({ code: 'member' }), 'viewer')
  assert.equal(adsRoleFor(undefined), 'viewer')
  assert.equal(adsRoleFor({ code: 'member' }, { isOwner: true }), 'owner')
})

test('areas need a minimum role', () => {
  assert.equal(adsCan('viewer', 'reports'), true)
  assert.equal(adsCan('viewer', 'campaigns.edit'), false)
  assert.equal(adsCan('manager', 'campaigns.edit'), true)
  assert.equal(adsCan('manager', 'accounts'), false)
  assert.equal(adsCan('admin', 'settings'), true)
  assert.equal(adsCan('admin', 'billing'), false)
  assert.equal(adsCan('owner', 'billing'), true)
  assert.equal(adsCan(null, 'overview'), false)
  assert.equal(adsCan('owner', 'no-such-area'), false)
})

test('frontend and backend role tables agree', () => {
  assert.deepEqual(backend.AREA_MIN_ROLE, AREA_MIN_ROLE)
  for (const role of ADS_ROLES) for (const area of Object.keys(AREA_MIN_ROLE)) assert.equal(backend.adsCan(role, area), adsCan(role, area), `${role} ${area}`)
})
