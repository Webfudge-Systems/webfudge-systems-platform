'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { cleanDraft, readPlainly, draftFromText } = require('../src/utils/invoice-draft');
const pick = (d) => d.lines.map((l) => [l.name, l.qty, l.rate]);

test('reads item, customer, quantity, price and days to pay', () => {
  const d = readPlainly('Website design for Acme, 2 pages at 15,000, due in 10 days');
  assert.equal(d.customer, 'Acme');
  assert.deepEqual(d.lines, [{ name: 'Website design', description: '2 pages', qty: 2, rate: 15000 }]);
  assert.equal(d.dueDays, 10);
});

test('reads other common ways to write it', () => {
  const a = readPlainly('Invoice Blue Sky Ltd for logo design 5k and hosting 2000, 10% discount, net 30');
  assert.equal(a.customer, 'Blue Sky Ltd');
  assert.deepEqual(pick(a), [['Logo design', 1, 5000], ['Hosting', 1, 2000]]);
  assert.equal(a.discount, 700);
  assert.equal(a.dueDays, 30);

  const b = readPlainly('Consulting for Acme, 2 at 15000 plus 18% GST, due in 2 weeks');
  assert.deepEqual(pick(b), [['Consulting', 2, 15000]]);
  assert.equal(b.lines[0].taxRate, 18);
  assert.equal(b.dueDays, 14);

  const c = readPlainly('SEO for Nova Foods at ₹1,50,000');
  assert.equal(c.customer, 'Nova Foods');
  assert.deepEqual(pick(c), [['SEO', 1, 150000]]);

  const e = readPlainly('invoice for Acme, 3 hours at 1.5 lakh, due on receipt');
  assert.equal(e.customer, 'Acme');
  assert.deepEqual(pick(e), [['Hours', 3, 150000]]);
  assert.equal(e.dueDays, 0);
});

test('keeps an item without a price and never throws', () => {
  assert.deepEqual(pick(readPlainly('Website design for Acme')), [['Website design', 1, null]]);
  assert.deepEqual(readPlainly('').lines, []);
  assert.deepEqual(readPlainly(null).lines, []);
});

test('values are checked and kept within limits', () => {
  const d = cleanDraft({
    customer: ` ${'a'.repeat(500)}`, dueDays: 9999, discount: 999999, notes: 7,
    lines: [{ name: 'A', qty: -3, rate: 'x', taxRate: 17 }, { name: '', qty: 1, rate: 5 }, null, { name: 'B', qty: 2, rate: 100.005, taxRate: 18 }],
  });
  assert.equal(d.customer.length, 120);
  assert.deepEqual(d.lines, [{ name: 'A', description: '', qty: 1, rate: null }, { name: 'B', description: '', qty: 2, rate: 100.01, taxRate: 18 }]);
  assert.equal(d.dueDays, 365);
  assert.equal(d.discount, 200.02);
  assert.equal(cleanDraft({ dueDays: -4 }).dueDays, null);
  assert.deepEqual(cleanDraft('nonsense').lines, []);
});

test('works without AI', async () => {
  const before = process.env.AI_ENABLED;
  process.env.AI_ENABLED = 'false';
  const r = await draftFromText({ log: { info() {} } }, { state: {} }, 'Hosting for Acme, 12 months at 500');
  if (before === undefined) delete process.env.AI_ENABLED; else process.env.AI_ENABLED = before;
  assert.equal(r.by, 'plain');
  assert.deepEqual(pick(r.draft), [['Hosting', 12, 500]]);
});
