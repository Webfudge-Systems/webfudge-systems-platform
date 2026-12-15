'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { invoiceRoleFor, INVOICE_ROLES, invoiceCan } = require('../src/utils/invoice-roles');
const { PLANS } = require('../src/utils/saas-catalog');
const { PLAN_LIMITS } = require('../src/utils/saas-plans');

test('invoice roles map onto organization roles', () => {
  assert.equal(invoiceRoleFor({ code: 'admin' }, { isOwner: true }), 'owner');
  assert.equal(invoiceRoleFor({ code: 'acme-admin', name: 'Admin' }), 'admin');
  assert.equal(invoiceRoleFor({ code: 'manager' }), 'manager');
  assert.equal(invoiceRoleFor({ code: 'member' }), 'member');
  assert.equal(invoiceRoleFor(null), 'member');
  assert.deepEqual(INVOICE_ROLES, ['owner', 'admin', 'manager', 'member']);
});

test('invoice permissions rise with the role', () => {
  assert.equal(invoiceCan('member', 'invoices'), true);
  assert.equal(invoiceCan('member', 'reports'), false);
  assert.equal(invoiceCan('manager', 'payments'), true);
  assert.equal(invoiceCan('admin', 'settings'), true);
  assert.equal(invoiceCan('admin', 'billing'), false);
  assert.equal(invoiceCan('owner', 'billing'), true);
});

test('invoice is a free app in the catalogue', () => {
  assert.equal(PLANS.invoice.length, 1);
  assert.equal(PLANS.invoice[0].code, 'free');
  assert.equal(PLANS.invoice[0].pricePerUserMonthly, 0);
  assert.ok(PLAN_LIMITS.invoice.free && PLAN_LIMITS.invoice.trial);
});
