'use strict';

/**
 * Connect C18: wallet ledger, top-ups, low-balance alerts, seats, gating, isolation.
 * Razorpay and mail are mocked. Real Strapi on a throwaway SQLite DB.
 *   npm run test:connect-billing   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-cbilling-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
const TEST_KEY = crypto.randomBytes(32).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: TEST_KEY,
  RAZORPAY_KEY_ID: 'rzp_test_mock', RAZORPAY_KEY_SECRET: 'mock_secret', RAZORPAY_WEBHOOK_SECRET: 'mock_whsec',
});
delete process.env.REDIS_URL;
delete process.env.RESEND_API_KEY;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

async function api(method, url, { token, body, org } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const create = (uid, data) => app.entityService.create(uid, { data });
const asA = (m, u, b) => api(m, u, { token: ids.jwtA, org: ids.orgA, body: b });
const asB = (m, u, b) => api(m, u, { token: ids.jwtB, org: ids.orgB, body: b });
const inbox = () => require('../../src/utils/connect-inbox');

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;

  const { addMember } = require('../../src/utils/saas-org');
  let [connectApp] = await app.entityService.findMany('api::app.app', { filters: { slug: 'connect' }, limit: 1 });
  if (!connectApp) connectApp = await create('api::app.app', { name: 'Connect', slug: 'connect' });
  const user = async (name) =>
    app.plugin('users-permissions').service('user').add({ username: `${name}${Date.now()}`, email: `${name.toLowerCase()}@connect.test`, firstName: name, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `cn-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    await create('api::subscription.subscription', key === 'A'
      ? { organization: org.id, app: connectApp.id, status: 'active', planCode: 'standard', totalUsers: 3, startDate: new Date(), currentPeriodEnd: new Date(Date.now() + 20 * 864e5) }
      : { organization: org.id, app: connectApp.id, status: 'trial', planCode: 'trial', startDate: new Date(), trialEndDate: new Date(Date.now() + 10 * 864e5) });
    const u = await user(`Agent${key}`);
    ids[`user${key}`] = u.id;
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  const m = await user('Member');
  ids.userM = m.id;
  await addMember(app, { orgId: ids.orgA, userId: m.id, role: 'Member' });
  ids.jwtM = app.plugin('users-permissions').service('jwt').issue({ id: m.id });
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});


const W = () => require('../../src/utils/connect-wallet');
const rz = require('../../src/utils/razorpay');
const sign = (orderId, paymentId) => crypto.createHmac('sha256', 'mock_secret').update(`${orderId}|${paymentId}`).digest('hex');
const asM = (m, u, b) => api(m, u, { token: ids.jwtM, org: ids.orgA, body: b });
const sent = { mails: [], notes: [] };
let orderSeq = 0;
rz.createOrder = async ({ amount }) => ({ id: `order_mock${++orderSeq}`, amount });

before(() => {
  W().setDeps({ sendMail: async (m) => { sent.mails.push(m); return { sent: false }; }, notifyUsers: async (n) => { sent.notes.push(n); } });
});

test('pricing defaults are marked unconfirmed; overrides apply', () => {
  const P = require('../../src/utils/connect-pricing');
  assert.equal(P.RATES_CONFIRMED, false);
  assert.deepEqual(Object.keys(P.DEFAULT_RATES_PAISE).sort(), ['authentication', 'marketing', 'service', 'utility']);
  assert.equal(P.priceFor('marketing', 3, { marketing: 200 }), 600);
  assert.equal(P.priceFor('weird', 1), P.DEFAULT_RATES_PAISE.marketing, 'unknown category priced as marketing');
  assert.equal(P.priceFor('utility', 2, { utility: -5 }), P.DEFAULT_RATES_PAISE.utility * 2, 'bad override ignored');
});

test('ledger: credit, idempotent charge by ref, no overdraft, zero charge is free', async () => {
  assert.equal(await W().canSpend(ids.orgA, 1), false);
  assert.equal((await W().credit(ids.orgA, 100000, { ref: 'seed-1', type: 'adjustment', reason: 'test seed' })).balancePaise, 100000);
  assert.equal((await W().credit(ids.orgA, 100000, { ref: 'seed-1', type: 'adjustment' })).duplicate, true, 'same credit ref twice = once');
  const a = await W().charge(ids.orgA, 110, { ref: 'msg-1', reason: 'campaign', category: 'marketing' });
  const b = await W().charge(ids.orgA, 110, { ref: 'msg-1', reason: 'campaign', category: 'marketing' });
  assert.equal(a.ok && !a.duplicate, true);
  assert.equal(b.duplicate, true);
  assert.equal(await W().getBalance(ids.orgA), 100000 - 110, 'charged once');
  const over = await W().charge(ids.orgA, 999999, { ref: 'big-1', category: 'marketing' });
  assert.equal(over.ok, false);
  assert.equal(over.code, 'INSUFFICIENT_BALANCE');
  assert.equal(await W().getBalance(ids.orgA), 100000 - 110, 'failed charge leaves balance untouched');
  assert.equal((await W().charge(ids.orgA, 0, { ref: 'free-1', category: 'service' })).ok, true);
  await assert.rejects(() => W().charge(ids.orgA, 1.5, { ref: 'x' }), /whole number/);
  await assert.rejects(() => W().charge(ids.orgA, 5, {}), /ref/);
  await W().charge(ids.orgA, 100000 - 110, { ref: 'drain-1', category: 'marketing' }); // back to 0 for later tests
});

test('concurrency: parallel charges never overspend; duplicate refs charge once', async () => {
  await W().credit(ids.orgA, 1000, { ref: 'conc-seed', type: 'adjustment' });
  const results = await Promise.all(Array.from({ length: 30 }, (_, i) => W().charge(ids.orgA, 100, { ref: `conc-${i}`, category: 'utility' })));
  assert.equal(results.filter((r) => r.ok).length, 10, 'exactly 10 x 100 fit in 1000');
  assert.equal(await W().getBalance(ids.orgA), 0);
  const w = await W().getWallet(ids.orgA);
  assert.ok(w.balancePaise >= 0);
  await W().credit(ids.orgA, 500, { ref: 'conc-seed2', type: 'adjustment' });
  const same = await Promise.all(Array.from({ length: 8 }, () => W().charge(ids.orgA, 100, { ref: 'same-ref', category: 'utility' })));
  assert.equal(same.filter((r) => r.ok && !r.duplicate).length, 1);
  assert.equal(await W().getBalance(ids.orgA), 400);
  await W().charge(ids.orgA, 400, { ref: 'conc-drain', category: 'utility' });
  // ledger sums to the balance
  const all = await app.db.query('api::connect-billing.wallet-transaction').findMany({ where: { organization: ids.orgA } });
  assert.equal(all.reduce((n, t) => n + t.amountPaise, 0), await W().getBalance(ids.orgA));
});

test('top-up: GST, bad signature changes nothing, client callback + webhook credit once', async () => {
  const r = await asA('POST', '/connect-billing/topups', { amountPaise: 100000 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const t = r.body.data;
  assert.equal(t.amount, 118000, '₹1000 + 18% GST');
  assert.equal(t.quote.creditPaise, 100000);
  assert.equal((await asA('POST', '/connect-billing/topups', { amountPaise: 100 })).status, 400, 'below minimum');
  assert.equal((await asA('POST', '/connect-billing/topups', { amountPaise: 99999999 })).status, 400, 'above maximum');

  const before = await W().getBalance(ids.orgA);
  const bad = await asA('POST', '/connect-billing/topups/verify', { razorpay_order_id: t.orderId, razorpay_payment_id: 'pay_1', razorpay_signature: 'nope' });
  assert.equal(bad.status, 400);
  assert.equal(await W().getBalance(ids.orgA), before, 'signature failure leaves balance untouched');

  const good = { razorpay_order_id: t.orderId, razorpay_payment_id: 'pay_1', razorpay_signature: sign(t.orderId, 'pay_1') };
  const hook = JSON.stringify({ event: 'order.paid', payload: { order: { entity: { id: t.orderId } }, payment: { entity: { id: 'pay_1', order_id: t.orderId } } } });
  const hookSig = crypto.createHmac('sha256', 'mock_whsec').update(hook).digest('hex');
  const [v1, v2, hk] = await Promise.all([
    asA('POST', '/connect-billing/topups/verify', good),
    asA('POST', '/connect-billing/topups/verify', good),
    fetch(`${base}/api/billing/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': hookSig }, body: hook }),
  ]);
  assert.equal(v1.status, 200);
  assert.equal(v2.status, 200);
  assert.equal(hk.status, 200);
  assert.equal(await W().getBalance(ids.orgA), before + 100000, 'credited exactly once');
  const topups = await app.db.query('api::connect-billing.wallet-transaction').findMany({ where: { organization: ids.orgA, type: 'topup', ref: { $contains: 'topup:' } } });
  assert.equal(topups.length, 1);
  assert.match(topups[0].metadata.invoiceNumber, /^WF-\d{4}-\d{6}$/);
  assert.equal(topups[0].metadata.gstPaise, 18000);

  const inv = await asA('GET', `/billing/invoices/${topups[0].metadata.paymentId}`);
  assert.equal(inv.status, 200, 'GST invoice downloadable');
  assert.equal(inv.body.invoice.taxAmount, 180);
  assert.equal(inv.body.invoice.amountTotal, 1180);
  await W().charge(ids.orgA, 100000, { ref: 'topup-drain', category: 'marketing' });
});

test('failed payment: webhook payment.failed marks it failed and credits nothing', async () => {
  const t = (await asA('POST', '/connect-billing/topups', { amountPaise: 50000 })).body.data;
  const before = await W().getBalance(ids.orgA);
  const hook = JSON.stringify({ event: 'payment.failed', payload: { payment: { entity: { id: 'pay_f', order_id: t.orderId, error_description: 'declined' } } } });
  const res = await fetch(`${base}/api/billing/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': crypto.createHmac('sha256', 'mock_whsec').update(hook).digest('hex') }, body: hook });
  assert.equal(res.status, 200);
  const pay = await app.entityService.findOne('api::billing-payment.billing-payment', t.paymentId);
  assert.equal(pay.status, 'failed');
  assert.equal(await W().getBalance(ids.orgA), before);
});

test('low-balance alert fires once per threshold crossing and re-arms after top-up', async () => {
  sent.mails.length = 0; sent.notes.length = 0;
  await W().credit(ids.orgA, 60000, { ref: 'alert-seed', type: 'adjustment' }); // ₹600: above both thresholds
  assert.equal(sent.notes.length, 0);
  await W().charge(ids.orgA, 20000, { ref: 'al-1', category: 'marketing' }); // ₹400 < ₹500
  assert.equal(sent.notes.length, 1, 'low alert');
  assert.equal(await W().walletState(ids.orgA), 'low');
  await W().charge(ids.orgA, 5000, { ref: 'al-2', category: 'marketing' });
  await W().charge(ids.orgA, 5000, { ref: 'al-3', category: 'marketing' });
  assert.equal(sent.notes.length, 1, 'no repeat while still low');
  await W().charge(ids.orgA, 30000, { ref: 'al-4', category: 'marketing' }); // to 0
  assert.equal(sent.notes.length, 2, 'empty alert');
  assert.match(sent.notes[1].title, /empty/i);
  assert.equal(await W().walletState(ids.orgA), 'empty');
  assert.equal(await W().canSpend(ids.orgA, 1), false);
  assert.ok(sent.mails.length >= 2 && sent.mails.every((m) => /@connect\.test$/.test(m.to)), 'mails go through the stub, to admins only');
  assert.ok(!sent.mails.some((m) => /member@/.test(m.to)), 'non-admin members are not alerted');
  await W().credit(ids.orgA, 100000, { ref: 'alert-topup', type: 'topup' });
  assert.equal(await W().walletState(ids.orgA), 'ok');
  const n = sent.notes.length;
  await W().charge(ids.orgA, 60000, { ref: 'al-5', category: 'marketing' });
  assert.equal(sent.notes.length, n + 1, 'alert re-arms after the top-up');
  await W().charge(ids.orgA, await W().getBalance(ids.orgA), { ref: 'al-drain', category: 'marketing' });
});

test('settings: thresholds validated and saved', async () => {
  assert.equal((await asA('PUT', '/connect-billing/settings', { thresholdsPaise: [] })).status, 400);
  assert.equal((await asA('PUT', '/connect-billing/settings', { thresholdsPaise: [-5] })).status, 400);
  const ok = await asA('PUT', '/connect-billing/settings', { thresholdsPaise: [0, 100000] });
  assert.deepEqual(ok.body.data.thresholdsPaise, [100000, 0]);
  await asA('PUT', '/connect-billing/settings', { thresholdsPaise: [50000, 0] });
});

test('transactions + statement + CSV', async () => {
  const list = await asA('GET', '/connect-billing/transactions?type=charge&pageSize=5');
  assert.equal(list.status, 200);
  assert.ok(list.body.data.items.length <= 5 && list.body.data.items.every((t) => t.type === 'charge'));
  assert.ok(list.body.data.pagination.total > 5);
  const cat = await asA('GET', '/connect-billing/transactions?category=utility');
  assert.ok(cat.body.data.items.every((t) => t.category === 'utility'));
  const st = await asA('GET', '/connect-billing/statement');
  assert.equal(st.status, 200);
  assert.ok(st.body.data.categories.find((c) => c.category === 'marketing').amountPaise > 0);
  assert.equal(st.body.data.closingPaise, await W().getBalance(ids.orgA));
  const csv = await fetch(`${base}/api/connect-billing/statement?format=csv`, { headers: { Authorization: `Bearer ${ids.jwtA}`, 'X-Organization-Id': String(ids.orgA) } });
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  const text = await csv.text();
  assert.match(text.split('\r\n')[0], /^Date \(UTC\),Type,Category/);
  assert.ok(text.split('\r\n').length > 5);
});

test('role gating: plain members cannot see or move wallet money', async () => {
  for (const [m, u, b] of [['GET', '/connect-billing/overview'], ['GET', '/connect-billing/transactions'], ['GET', '/connect-billing/statement'], ['PUT', '/connect-billing/settings', { thresholdsPaise: [1] }], ['POST', '/connect-billing/topups', { amountPaise: 100000 }]]) {
    assert.equal((await asM(m, u, b)).status, 403, `${m} ${u}`);
  }
  assert.equal((await api('GET', '/connect-billing/overview')).status, 401);
});

test('cross-org isolation: other org sees none of it; same ref in two orgs is two entries', async () => {
  await W().credit(ids.orgB, 700, { ref: 'seed-1', type: 'adjustment' }); // same ref string as orgA used
  assert.equal(await W().getBalance(ids.orgB), 700);
  const b = await asB('GET', '/connect-billing/transactions');
  assert.equal(b.body.data.items.length, 1);
  assert.ok(b.body.data.items.every((t) => t.balanceAfterPaise === 700));
  const ov = await asB('GET', '/connect-billing/overview');
  assert.equal(ov.body.data.wallet.balancePaise, 700);
  // orgB cannot verify a payment that belongs to orgA
  const t = (await asA('POST', '/connect-billing/topups', { amountPaise: 50000 })).body.data;
  const res = await asB('POST', '/connect-billing/topups/verify', { razorpay_order_id: t.orderId, razorpay_payment_id: 'pay_x', razorpay_signature: sign(t.orderId, 'pay_x') });
  assert.equal(res.status, 404);
  assert.equal(await W().getBalance(ids.orgA), 0);
  await W().charge(ids.orgB, 700, { ref: 'b-drain', category: 'utility' });
});

test('seats: invite beyond the plan is blocked with an upgrade message; accept is blocked too', async () => {
  const ov = await asA('GET', '/connect-billing/overview');
  assert.equal(ov.body.data.seats.limit, 3);
  assert.equal(ov.body.data.seats.used, 2);
  assert.equal(ov.body.data.seats.remaining, 1);
  const tooMany = await asA('POST', `/saas/organizations/${ids.orgA}/invitations`, { invites: [{ email: 'x1@connect.test' }, { email: 'x2@connect.test' }] });
  assert.equal(tooMany.status, 400, JSON.stringify(tooMany.body));
  assert.match(tooMany.body.error.message, /Connect plan includes 3 agents/);
  assert.equal(tooMany.body.error.details.code, 'PLAN_USER_LIMIT');
  const one = await asA('POST', `/saas/organizations/${ids.orgA}/invitations`, { invites: [{ email: 'late@connect.test' }] });
  assert.equal(one.status < 300, true, JSON.stringify(one.body));
  const again = await asA('POST', `/saas/organizations/${ids.orgA}/invitations`, { invites: [{ email: 'x3@connect.test' }] });
  assert.equal(again.status, 400, 'pending invite holds the last seat');

  // someone fills the seat another way, then the invitee tries to accept
  const { addMember } = require('../../src/utils/saas-org');
  const sneaky = await app.plugin('users-permissions').service('user').add({ username: `sn${Date.now()}`, email: 'sneaky@connect.test', firstName: 'S', password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  await addMember(app, { orgId: ids.orgA, userId: sneaky.id, role: 'Member' });
  const late = await app.plugin('users-permissions').service('user').add({ username: `lt${Date.now()}`, email: 'late@connect.test', firstName: 'L', password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  const inv = (await app.entityService.findMany('api::invitation.invitation', { filters: { organization: ids.orgA, email: 'late@connect.test' }, limit: 1 }))[0];
  const jwtLate = app.plugin('users-permissions').service('jwt').issue({ id: late.id });
  const acc = await api('POST', `/saas/invitations/${inv.token}/accept`, { token: jwtLate });
  assert.equal(acc.status, 400, JSON.stringify(acc.body));
  assert.match(acc.body.error.message, /agents/);
  const stillIn = await app.entityService.count('api::organization-user.organization-user', { filters: { organization: ids.orgA, user: late.id } });
  assert.equal(stillIn, 0);
});

test('chatbot limits and AI feature gate follow the plan', async () => {
  const P = require('../../src/utils/connect-plan');
  assert.equal(await P.chatbotLimit(app, ids.orgA), 1, 'Pro: 1 chatbot');
  const { planEntitlements } = require('../../src/utils/saas-plans');
  assert.ok(!planEntitlements({ app: { slug: 'connect' }, planCode: 'standard', status: 'active' }).features.includes('connect.ai'));
  assert.ok(planEntitlements({ app: { slug: 'connect' }, planCode: 'professional', status: 'active' }).features.includes('connect.ai'));
});

test('trial → paid: flat quote has no per-user wording; checkout + verify activates the plan with 3 agents', async () => {
  const [plan] = await app.entityService.findMany('api::plan.plan', { filters: { code: 'standard', app: { slug: 'connect' } }, limit: 1 });
  assert.ok(plan, 'Connect Pro plan is seeded');
  const q = await asB('POST', '/billing/quote', { organizationId: ids.orgB, app: 'connect', plan: 'standard', cycle: 'monthly' });
  assert.equal(q.status, 200, JSON.stringify(q.body));
  assert.equal(q.body.quote.subtotal, 1999);
  assert.equal(q.body.quote.users, 3);
  assert.match(q.body.quote.description, /Pro/);
  const co = await asB('POST', '/billing/checkout', { organizationId: ids.orgB, app: 'connect', plan: 'standard', cycle: 'monthly' });
  assert.equal(co.status, 200, JSON.stringify(co.body));
  const v = await asB('POST', '/billing/verify', { razorpay_order_id: co.body.orderId, razorpay_payment_id: 'pay_plan', razorpay_signature: sign(co.body.orderId, 'pay_plan') });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  const sub = (await app.entityService.findMany('api::subscription.subscription', { filters: { organization: ids.orgB }, limit: 1 }))[0];
  assert.equal(sub.status, 'active');
  assert.equal(sub.planCode, 'standard');
  assert.equal(sub.totalUsers, 3);
  assert.equal((await asB('GET', '/connect-billing/overview')).body.data.seats.limit, 3);
});
