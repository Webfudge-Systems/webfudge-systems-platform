import test from 'node:test'
import assert from 'node:assert/strict'
import { addMonths, dateRange, hours, initials, money, setTimeZone, shortMoney, time } from '../lib/format.js'

test('money uses Indian grouping and short forms', () => {
  assert.equal(money(1234567), '₹12,34,567')
  assert.equal(shortMoney(2840000), '₹28.4L')
  assert.equal(shortMoney(30000000), '₹3Cr')
  assert.equal(shortMoney(45000), '₹45,000')
})

test('months step across years', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01')
  assert.equal(addMonths('2026-01', -1), '2025-12')
})

test('durations, ranges and initials', () => {
  assert.equal(hours(485), '8h 05m')
  assert.equal(hours(0), '–')
  assert.equal(dateRange('2026-08-03', '2026-08-03'), '3 Aug')
  assert.equal(dateRange('2026-08-03', '2026-08-05'), '3 Aug to 5 Aug')
  assert.equal(initials('Asha Rao Iyer'), 'AR')
})

test('times are shown in the office time zone, not the browser one', () => {
  setTimeZone('Asia/Kolkata')
  assert.match(time('2026-08-03T04:00:00.000Z'), /9:30/)
})
