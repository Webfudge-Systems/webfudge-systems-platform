'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { computeTotals, deriveStatus, formatInvoiceNumber, addInterval } = require('../src/utils/invoice-math');
const { summarize } = require('../src/utils/invoice-report');
const { invoiceRoleFor, invoiceCan } = require('../src/utils/invoice-roles');

test('totals: line items, tax and discount', () => {
  const t = computeTotals({ lineItems: [{ quantity: 2, rate: 500 }, { quantity: 1, rate: 1000, taxRate: 0 }], taxRate: 18, discount: 200 });
  assert.equal(t.subtotal, 2000);
  assert.equal(t.tax, 162); // 18% of the 1000 taxable line = 180, scaled by the discount (1800/2000)
  assert.equal(t.total, 1962);
  assert.equal(t.balanceDue, 1962);
});

test('totals: paid and balance never go negative', () => {
  const t = computeTotals({ lineItems: [{ quantity: 1, rate: 100 }], taxRate: 0, amountPaid: 150 });
  assert.equal(t.balanceDue, 0);
});

test('status follows payments and due date, drafts stay drafts', () => {
  const today = new Date('2026-06-10T00:00:00Z');
  assert.equal(deriveStatus({ status: 'DRAFT', total: 100, amountPaid: 0 }, today), 'DRAFT');
  assert.equal(deriveStatus({ status: 'CANCELLED', total: 100, amountPaid: 100 }, today), 'CANCELLED');
  assert.equal(deriveStatus({ status: 'SENT', total: 100, amountPaid: 100 }, today), 'PAID');
  assert.equal(deriveStatus({ status: 'SENT', total: 100, amountPaid: 40 }, today), 'PARTIAL');
  assert.equal(deriveStatus({ status: 'SENT', total: 100, amountPaid: 0, dueDate: '2026-06-01' }, today), 'OVERDUE');
  assert.equal(deriveStatus({ status: 'SENT', total: 100, amountPaid: 0, dueDate: '2026-06-30' }, today), 'SENT');
});

test('invoice numbers and recurring dates', () => {
  assert.equal(formatInvoiceNumber('INV-', 7), 'INV-0007');
  assert.equal(formatInvoiceNumber(null, 12), 'INV-0012');
  assert.equal(addInterval('2026-01-31', 'WEEKLY'), '2026-02-07');
  assert.equal(addInterval('2026-01-15', 'MONTHLY'), '2026-02-15');
  assert.equal(addInterval('2026-01-15', 'QUARTERLY'), '2026-04-15');
  assert.equal(addInterval('2026-01-15', 'YEARLY'), '2027-01-15');
});

test('report summary ignores drafts and cancelled invoices', () => {
  const inv = [
    { status: 'PAID', total: 1000, balanceDue: 0, invoiceDate: '2026-05-02', billToCompany: 'Acme' },
    { status: 'OVERDUE', total: 500, balanceDue: 500, dueDate: '2026-05-20', invoiceDate: '2026-05-05', billToName: 'Bob' },
    { status: 'DRAFT', total: 900, balanceDue: 900 },
    { status: 'CANCELLED', total: 700, balanceDue: 700 },
  ];
  const r = summarize(inv, [{ amount: 1000, paidOn: '2026-05-10' }], new Date('2026-06-10T00:00:00Z'));
  assert.equal(r.totals.billed, 1500);
  assert.equal(r.totals.collected, 1000);
  assert.equal(r.totals.outstanding, 500);
  assert.equal(r.totals.overdue, 500);
  assert.equal(r.totals.drafts, 1);
  assert.equal(r.topCustomers[0].name, 'Acme');
});

test('roles gate the Invoice areas', () => {
  assert.equal(invoiceCan(invoiceRoleFor({ code: 'member' }), 'invoices'), true);
  assert.equal(invoiceCan(invoiceRoleFor({ code: 'member' }), 'payments'), false);
  assert.equal(invoiceCan(invoiceRoleFor({ code: 'manager' }), 'reports'), true);
  assert.equal(invoiceCan(invoiceRoleFor({ code: 'admin' }), 'settings'), true);
});
