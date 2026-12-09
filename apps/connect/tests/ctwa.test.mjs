import test from 'node:test'
import assert from 'node:assert/strict'
import { adTitle, isEmptyReport, money } from '../lib/ctwa.js'

test('adTitle: campaign / ad name, falls back to headline then ad id', () => {
  assert.equal(adTitle({ campaignName: 'Spring', adName: 'Video 1', adId: '9' }), 'Spring / Video 1')
  assert.equal(adTitle({ adId: '9', headline: 'Big sale' }), 'Big sale')
  assert.equal(adTitle({ adId: '9' }), 'Ad 9')
  assert.equal(adTitle(null), '')
})

test('report helpers: empty detection and money formatting', () => {
  assert.equal(isEmptyReport(null), true)
  assert.equal(isEmptyReport({ ads: [] }), true)
  assert.equal(isEmptyReport({ ads: [{}] }), false)
  assert.equal(money(null), '–')
  assert.equal(money(1000).replace(/\D/g, ''), '1000')
})
