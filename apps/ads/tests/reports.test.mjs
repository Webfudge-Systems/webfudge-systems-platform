import test from 'node:test'
import assert from 'node:assert/strict'
import { toCsv, REPORT_COLUMNS } from '../lib/csv.js'
import { delta, compact, rangeFor, money } from '../lib/format.js'

test('csv escapes quotes, commas and spreadsheet formulas', () => {
  const csv = toCsv([{ key: 'name', label: 'Name' }, { key: 'n', label: 'N' }], [{ name: '=HYPERLINK("x")', n: 1 }, { name: 'a, "b"', n: 2 }, { name: '-5', n: 3 }])
  const lines = csv.split('\r\n')
  assert.equal(lines[0], 'Name,N')
  assert.ok(lines[1].startsWith('"\'=HYPERLINK'), lines[1])
  assert.equal(lines[2], '"a, ""b""",2')
  assert.equal(lines[3], '-5,3')
})

test('report export has one row per input row and the expected header', () => {
  const rows = [{ name: 'A', spend: 10, impressions: 100, reach: 80, clicks: 5, ctr: 0.05, results: 2, costPerResult: 5, roas: 0 }]
  const lines = toCsv(REPORT_COLUMNS, rows).split('\r\n')
  assert.equal(lines.length, 2)
  assert.equal(lines[0], 'Name,Spend,Impressions,Reach,Clicks,CTR %,Results,Cost per result,ROAS')
  assert.equal(lines[1], 'A,10.00,100,80,5,5.00,2,5.00,0.00')
})

test('delta is inverted for cost metrics and empty without a previous period', () => {
  assert.equal(delta(100, 0), null)
  assert.deepEqual(delta(110, 100), { text: '+10.0%', type: 'increase' })
  assert.equal(delta(90, 100, { inverse: true }).type, 'increase')
  assert.equal(delta(110, 100, { inverse: true }).type, 'decrease')
})

test('ranges are inclusive and formats are compact', () => {
  const r = rangeFor('7', new Date('2026-03-10T12:00:00'))
  assert.deepEqual(r, { from: '2026-03-04', to: '2026-03-10' })
  assert.equal(compact(1500), '1.5k')
  assert.match(money(1234), /1,234/)
})
