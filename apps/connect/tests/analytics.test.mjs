import test from 'node:test'
import assert from 'node:assert/strict'
import { presetRange, buildQuery, formatDuration, formatPct, isEmptySummary } from '../lib/analytics.js'
import { connectCan } from '../lib/roles.js'

test('analytics is Manager+ only', () => {
  assert.equal(connectCan('agent', 'analytics'), false)
  for (const r of ['manager', 'admin', 'owner']) assert.equal(connectCan(r, 'analytics'), true)
})

test('presets are inclusive local-day ranges ending today in the zone', () => {
  const now = new Date('2026-03-10T20:00:00Z')
  assert.deepEqual(presetRange('today', 'UTC', now), { from: '2026-03-10', to: '2026-03-10' })
  assert.deepEqual(presetRange('today', 'Asia/Kolkata', now), { from: '2026-03-11', to: '2026-03-11' })
  assert.deepEqual(presetRange('7d', 'UTC', now), { from: '2026-03-04', to: '2026-03-10' })
  assert.deepEqual(presetRange('30d', 'UTC', now), { from: '2026-02-09', to: '2026-03-10' })
})

test('buildQuery rejects incomplete or inverted custom ranges and drops empty filters', () => {
  assert.equal(buildQuery({ from: '', to: '2026-03-10' }), null)
  assert.equal(buildQuery({ from: '2026-03-11', to: '2026-03-10' }), null)
  assert.deepEqual(buildQuery({ from: '2026-03-01', to: '2026-03-10', channelId: '', agentId: '4', tz: 'UTC' }), { from: '2026-03-01', to: '2026-03-10', tz: 'UTC', channelId: undefined, agentId: '4' })
})

test('formatting: durations, empty values, rates', () => {
  assert.equal(formatDuration(null), '–')
  assert.equal(formatDuration(45), '45s')
  assert.equal(formatDuration(180), '3m')
  assert.equal(formatDuration(3900), '1h 5m')
  assert.equal(formatDuration(7200), '2h')
  assert.equal(formatDuration(86400 * 3), '3d')
  assert.equal(formatPct(null), '–')
  assert.equal(formatPct(0.5), '50%')
  assert.equal(formatPct(1 / 3), '33.3%')
  assert.equal(isEmptySummary({ total: 0 }), true)
  assert.equal(isEmptySummary({ total: 2 }), false)
})
