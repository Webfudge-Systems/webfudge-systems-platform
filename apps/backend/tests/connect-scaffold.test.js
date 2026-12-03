'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { connectRoleFor, CONNECT_ROLES, connectCan } = require('../src/utils/connect-roles');
const { quote } = require('../src/utils/billing');
const { PLANS } = require('../src/utils/saas-catalog');
const { PLAN_LIMITS, FEATURES } = require('../src/utils/saas-plans');

test('connect roles map onto organization roles', () => {
  assert.equal(connectRoleFor({ code: 'admin' }, { isOwner: true }), 'owner');
  assert.equal(connectRoleFor({ code: 'admin' }), 'admin');
  assert.equal(connectRoleFor({ code: 'acme-admin', name: 'Admin' }), 'admin');
  assert.equal(connectRoleFor({ code: 'manager' }), 'manager');
  assert.equal(connectRoleFor({ code: 'member' }), 'agent');
  assert.equal(connectRoleFor(null), 'agent');
  assert.deepEqual(CONNECT_ROLES, ['owner', 'admin', 'manager', 'agent']);
});

test('connect permissions rise with the role', () => {
  assert.equal(connectCan('agent', 'inbox'), true);
  assert.equal(connectCan('agent', 'settings'), false);
  assert.equal(connectCan('manager', 'campaigns'), true);
  assert.equal(connectCan('manager', 'billing'), false);
  assert.equal(connectCan('admin', 'settings'), true);
  assert.equal(connectCan('admin', 'billing'), false);
  assert.equal(connectCan('owner', 'billing'), true);
});

test('connect plans are flat org prices with an agent cap', () => {
  const [pro, business] = PLANS.connect;
  assert.equal(PLANS.connect.length, 2);
  assert.equal(pro.code, 'standard');
  assert.equal(pro.flatPriceMonthly, 1999);
  assert.equal(pro.maxUsers, 3);
  assert.equal(business.flatPriceMonthly, 4999);
  assert.equal(business.maxUsers, 10);
  assert.equal(business.tier, 'business');
  assert.ok(PLAN_LIMITS.connect.trial);
  assert.ok(FEATURES['connect.ai']);
});

test('flat plan quote charges the plan price once, not per agent', () => {
  const plan = { code: 'standard', name: 'Pro', flatPriceMonthly: 1999, pricePerUserMonthly: 0, maxUsers: 3, yearlyDiscountPercent: 15 };
  const q = quote({ plan, cycle: 'monthly', users: 2, memberCount: 1, subscription: null, lastPaid: null });
  assert.equal(q.subtotal, 1999);
  assert.equal(q.users, 3);
  const y = quote({ plan, cycle: 'annual', users: 3, memberCount: 1, subscription: null, lastPaid: null });
  assert.equal(y.subtotal, 20389.8);
});

test('per-user plans are unchanged', () => {
  const plan = { code: 'standard', name: 'Pro', pricePerUserMonthly: 599, maxUsers: null, yearlyDiscountPercent: 15 };
  const q = quote({ plan, cycle: 'monthly', users: 4, memberCount: 1, subscription: null, lastPaid: null });
  assert.equal(q.subtotal, 2396);
});
