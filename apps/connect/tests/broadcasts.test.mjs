import test from 'node:test'
import assert from 'node:assert/strict'
import { funnel, parseCsv, pct } from '../lib/broadcasts.js'
import { connectCan } from '../lib/roles.js'

test('campaigns are Manager+ only', () => {
  assert.equal(connectCan('agent', 'campaigns'), false)
  for (const r of ['manager', 'admin', 'owner']) assert.equal(connectCan(r, 'campaigns'), true)
})

test('funnel rates are computed against the right base and empty bases show a dash', () => {
  const rows = funnel({ sent: 930, delivered: 700, read: 400, replied: 60, failed: 15, queued: 0 })
  const by = Object.fromEntries(rows.map((r) => [r.key, r.rate]))
  assert.equal(by.sent, '98.4%') // 930 of 945 attempted
  assert.equal(by.delivered, '75.3%')
  assert.equal(by.read, '57.1%')
  assert.equal(by.replied, '8.6%')
  assert.equal(by.failed, '1.6%')
  assert.equal(pct(0, 0), '–')
  assert.ok(funnel({}).every((r) => r.rate === '–'))
})

test('parseCsv handles quotes, CRLF, BOM, blank lines and ragged rows', () => {
  const rows = parseCsv('\uFEFFphone,name\r\n9876543210,"Rao, Asha"\r\n\r\n9811111111\r\n')
  assert.deepEqual(rows, [{ phone: '9876543210', name: 'Rao, Asha' }, { phone: '9811111111', name: '' }])
  assert.deepEqual(parseCsv('phone\n'), [])
  assert.deepEqual(parseCsv(''), [])
  assert.equal(parseCsv('a\n1\n2\n3', 2).length, 2)
})
