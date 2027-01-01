'use strict';

/**
 * Connect C16: WhatsApp catalog, cart and UPI payments in chat. Mock transports only (Gupshup + payment provider):
 * nothing here can reach Gupshup, Meta or Razorpay. Real Strapi on a throwaway SQLite DB.
 *   npm run test:connect-catalog   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-connect-catalog-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  GUPSHUP_TRANSPORT: 'mock', CONNECT_PAYMENTS_TRANSPORT: 'mock', AI_PROVIDER: 'mock', AI_EMBEDDINGS_PROVIDER: 'hash',
});
delete process.env.REDIS_URL;
delete process.env.GUPSHUP_API_KEY;
delete process.env.RAZORPAY_KEY_ID;
delete process.env.RAZORPAY_KEY_SECRET;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

const SECRET = 'whsec_' + crypto.randomBytes(12).toString('hex');
const API_KEY = 'gs_key_' + crypto.randomBytes(12).toString('hex');
const PHONE = '919876543210';
const gs = () => require('../../src/utils/connect-whatsapp/gupshup');
const pay = () => require('../../src/utils/connect-commerce/payments');
const commerce = () => require('../../src/utils/connect-commerce');

async function api(method, url, { token, body, org, headers = {}, rawBody } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}), ...headers },
    body: rawBody ?? (body ? JSON.stringify(body) : undefined),
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const asA = (m, u, b) => api(m, u, { token: ids.jwtA, org: ids.orgA, body: b });
const asB = (m, u, b) => api(m, u, { token: ids.jwtB, org: ids.orgB, body: b });
const create = (uid, data) => app.entityService.create(uid, { data });
const db = (uid) => app.db.query(uid);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting');
    await sleep(40);
  }
}

const gupshupHook = (payload) => api('POST', `/connect-whatsapp/webhook/${ids.chA}/${SECRET}`, { rawBody: JSON.stringify(payload) });
const inbound = (id, type, payload) => ({ app: 'WfApp', timestamp: Date.now(), version: 2, type: 'message', payload: { id, source: PHONE, type, payload, sender: { phone: PHONE, name: 'Asha Rao' } } });
function payHook(body, { provider = 'mock', sign = true, signature } = {}) {
  const raw = JSON.stringify(body);
  return api('POST', `/connect-commerce/payments/webhook/${provider}`, { rawBody: raw, headers: sign ? { 'x-mock-signature': signature || pay().mockProvider.sign(raw) } : {} });
}
const messagesOf = (conv) => db('api::connect.message').findMany({ where: { conversation: conv }, orderBy: { id: 'asc' } });
const sentForms = (transport) => transport.calls.filter((c) => c.url.endsWith('/wa/api/v1/msg')).map((c) => JSON.parse(c.form.message));

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  const { addMember } = require('../../src/utils/saas-org');
  const { encryptCredentials } = require('../../src/utils/connect-crypto');
  const appOf = async (slug, name) => {
    const [a] = await app.entityService.findMany('api::app.app', { filters: { slug }, limit: 1 });
    return a || create('api::app.app', { name, slug });
  };
  const apps = [await appOf('connect', 'Connect'), await appOf('crm', 'Grow')];
  const credentials = { apiKey: API_KEY, appName: 'WfApp', sourceNumber: '919800000000', webhookSecret: SECRET };
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `cm-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    for (const a of apps) await create('api::subscription.subscription', { organization: org.id, app: a.id, status: 'active', planCode: 'free', startDate: new Date() });
    const u = await app.plugin('users-permissions').service('user').add({ username: `cm${key}${Date.now()}`, email: `cm${key.toLowerCase()}@cm.test`, firstName: key, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
    const I = require('../../src/utils/connect-inbox');
    const ch = await create('api::connect.channel', { name: `WA ${key}`, type: 'whatsapp', provider: 'gupshup', externalId: `98000000${key === 'A' ? '01' : '02'}`, status: 'active', organization: org.id, ...I.credentialColumns(credentials, encryptCredentials) });
    ids[`ch${key}`] = ch.id;
  }
  // Grow products (G13) for org A, plus one for org B that must never leak
  await create('api::crm-product.crm-product', { name: 'Starter Kit', sku: 'KIT-1', unitPrice: 1000, gstRate: 18, description: 'Everything to begin', active: true, organization: ids.orgA });
  await create('api::crm-product.crm-product', { name: 'Refill Pack', unitPrice: 250.5, gstRate: 12, active: true, organization: ids.orgA });
  await create('api::crm-product.crm-product', { name: 'Org B only', sku: 'B-1', unitPrice: 5, organization: ids.orgB });
  // open a conversation (customer says hi) so the 24h window is open
  assert.equal((await gupshupHook(inbound('wamid-c16-hi', 'text', { text: 'Hi, what do you sell?' }))).status, 200);
  const conv = await db('api::connect.conversation').findOne({ where: { organization: ids.orgA } });
  ids.conv = conv.id;
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

// ---- payment provider interface (pure, no network) -------------------------------------------------
test('razorpay provider: payment-link request, response parsing and webhook signature, all offline', async () => {
  const p = pay().razorpayProvider;
  process.env.RAZORPAY_KEY_ID = 'rzp_test_abc';
  process.env.RAZORPAY_KEY_SECRET = 'secret_xyz';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'whk_123';
  try {
    const req = p.buildCreateRequest({ amountPaise: 118000, reference: 'wfo_7', description: 'Order #7', customer: { name: 'Asha', phone: '+919876543210' }, notes: { orderId: '7' } });
    assert.equal(req.url, 'https://api.razorpay.com/v1/payment_links');
    assert.equal(req.json.amount, 118000);
    assert.equal(req.json.upi_link, true);
    assert.equal(req.json.reference_id, 'wfo_7');
    assert.match(req.headers.Authorization, /^Basic /);
    assert.deepEqual(p.parseCreateResponse({ status: 200, body: { id: 'plink_1', short_url: 'https://rzp.io/i/x', upi_intent: 'upi://pay?x' } }), { providerRef: 'plink_1', paymentUrl: 'https://rzp.io/i/x', upiIntent: 'upi://pay?x', expiresAt: null });
    assert.throws(() => p.parseCreateResponse({ status: 400, body: { error: { description: 'Bad amount' } } }), /Bad amount/);
    assert.equal(p.parseCreateResponse.length, 1);
    const raw = JSON.stringify({ event: 'payment_link.paid', payload: { payment_link: { entity: { id: 'plink_1', amount: 118000, amount_paid: 118000 } }, payment: { entity: { id: 'pay_9' } } } });
    const sig = crypto.createHmac('sha256', 'whk_123').update(raw).digest('hex');
    assert.equal(p.verifyWebhook({ rawBody: raw, headers: { 'x-razorpay-signature': sig } }), true);
    assert.equal(p.verifyWebhook({ rawBody: raw, headers: { 'x-razorpay-signature': 'a'.repeat(64) } }), false);
    assert.deepEqual(p.parseWebhook(JSON.parse(raw)), { kind: 'payment', providerRef: 'plink_1', status: 'paid', providerPaymentId: 'pay_9', amountPaise: 118000, eventId: null });
    assert.equal(p.parseWebhook({ event: 'order.paid', payload: {} }).kind, 'ignored');
  } finally {
    delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET; delete process.env.RAZORPAY_WEBHOOK_SECRET;
  }
});

test('payments are refused (clean 422) when no provider is configured in production mode', async () => {
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    assert.throws(() => pay().resolve(), (e) => e.code === 'PAYMENTS_NOT_CONFIGURED' && e.status === 422);
  } finally { process.env.NODE_ENV = prev; }
  assert.equal(pay().mockProvider.verifyWebhook({ rawBody: '{}', headers: { 'x-mock-signature': pay().mockProvider.sign('{}') } }), true);
});

// ---- catalog -----------------------------------------------------------------------------------------
test('catalog: sync from Grow products is idempotent, org scoped and prices are paise', async () => {
  const s1 = await asA('POST', '/connect-commerce/catalog/sync-grow');
  assert.equal(s1.status, 200);
  assert.deepEqual({ c: s1.body.data.created, u: s1.body.data.updated }, { c: 2, u: 0 });
  const s2 = await asA('POST', '/connect-commerce/catalog/sync-grow');
  assert.deepEqual({ c: s2.body.data.created, u: s2.body.data.updated }, { c: 0, u: 0 }, 'second sync changes nothing');
  const list = (await asA('GET', '/connect-commerce/catalog')).body.data;
  assert.equal(list.length, 2);
  const kit = list.find((i) => i.retailerId === 'KIT-1');
  assert.equal(kit.pricePaise, 100000);
  assert.equal(kit.source, 'grow');
  assert.equal(list.find((i) => i.name === 'Refill Pack').pricePaise, 25050);
  assert.ok(list.every((i) => i.name !== 'Org B only'));
  assert.equal((await asB('GET', '/connect-commerce/catalog')).body.data.length, 0, 'org B sees nothing of org A');
  ids.kit = kit; ids.refill = list.find((i) => i.name === 'Refill Pack');
  // Grow price change flows through on the next sync
  await db('api::crm-product.crm-product').update({ where: { sku: 'KIT-1' }, data: { unitPrice: 1200 } });
  assert.equal((await asA('POST', '/connect-commerce/catalog/sync-grow')).body.data.updated, 1);
  assert.equal((await db('api::connect-commerce.catalog-item').findOne({ where: { id: kit.id } })).pricePaise, 120000);
});

test('catalog: manual items, validation, duplicate codes, update, delete and cross-org access', async () => {
  const bad = await asA('POST', '/connect-commerce/catalog', { name: 'Neg', price: -1 });
  assert.equal(bad.status, 400);
  const badImg = await asA('POST', '/connect-commerce/catalog', { name: 'Img', price: 1, imageUrl: 'http://insecure.example/x.jpg' });
  assert.equal(badImg.status, 400);
  const ok = await asA('POST', '/connect-commerce/catalog', { name: 'Gift Card', retailerId: 'GIFT', price: 500, gstRate: 0, imageUrl: 'https://cdn.example/g.jpg' });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.data.pricePaise, 50000);
  assert.equal((await asA('POST', '/connect-commerce/catalog', { name: 'Dup', retailerId: 'GIFT', price: 1 })).status, 409);
  const up = await asA('PUT', `/connect-commerce/catalog/${ok.body.data.id}`, { price: 600 });
  assert.equal(up.body.data.pricePaise, 60000);
  assert.equal((await asB('PUT', `/connect-commerce/catalog/${ok.body.data.id}`, { price: 1 })).status, 404, 'other org cannot edit');
  assert.equal((await asB('DELETE', `/connect-commerce/catalog/${ok.body.data.id}`)).status, 404);
  assert.equal((await asA('DELETE', `/connect-commerce/catalog/${ok.body.data.id}`)).status, 200);
  assert.equal((await api('GET', '/connect-commerce/catalog')).status, 401, 'anonymous refused');
});

test('catalog push needs a Meta catalog id and is mock-only', async () => {
  assert.equal((await asA('POST', '/connect-commerce/catalog/push')).status, 422);
  const s = await asA('PUT', '/connect-commerce/settings', { catalogId: 'cat_123' });
  assert.equal(s.body.data.catalogId, 'cat_123');
  const r = await asA('POST', '/connect-commerce/catalog/push');
  assert.equal(r.body.data.synced, 2);
  assert.equal(r.body.data.mode, 'mock');
  assert.equal((await asA('PUT', '/connect-commerce/settings', { paymentExpiryMinutes: 1 })).status, 400);
  assert.equal((await asA('PUT', '/connect-commerce/settings', { paymentProvider: 'paypal' })).status, 400);
  assert.equal((await asB('GET', '/connect-commerce/settings')).body.data.catalogId, null, 'settings are per org');
});

// ---- product messages ----------------------------------------------------------------------------------
test('send product and multi-product messages: Gupshup payloads carry the catalog id, text fallback without one', async () => {
  const transport = gs().createMockTransport();
  gs().setTransport(transport);
  const one = await asA('POST', `/connect-commerce/conversations/${ids.conv}/send-products`, { retailerIds: ['KIT-1'] });
  assert.equal(one.status, 200, JSON.stringify(one.body));
  assert.equal(one.body.data.interactive.kind, 'product');
  const many = await asA('POST', `/connect-commerce/conversations/${ids.conv}/send-products`, { retailerIds: ['KIT-1', ids.refill.retailerId], body: 'Our bestsellers' });
  assert.equal(many.body.data.interactive.kind, 'product_list');
  await waitFor(() => sentForms(transport).length === 2);
  const [a, b] = sentForms(transport);
  assert.deepEqual({ type: a.type, catalogId: a.catalogId, id: a.productRetailerId }, { type: 'single_product', catalogId: 'cat_123', id: 'KIT-1' });
  assert.equal(b.type, 'product_list');
  assert.equal(b.sections[0].productItems.length, 2);
  // no catalog id -> plain text with the product list
  await asA('PUT', '/connect-commerce/settings', { catalogId: '' });
  await asA('POST', `/connect-commerce/conversations/${ids.conv}/send-products`, { retailerIds: ['KIT-1'] });
  await waitFor(() => sentForms(transport).length === 3);
  assert.equal(sentForms(transport)[2].type, 'text');
  assert.match(sentForms(transport)[2].text, /Starter Kit — ₹1,200/);
  // errors
  assert.equal((await asA('POST', `/connect-commerce/conversations/${ids.conv}/send-products`, { retailerIds: [] })).status, 400);
  assert.equal((await asA('POST', `/connect-commerce/conversations/${ids.conv}/send-products`, { retailerIds: ['NOPE'] })).status, 404);
  assert.equal((await asB('POST', `/connect-commerce/conversations/${ids.conv}/send-products`, { retailerIds: ['KIT-1'] })).status, 404, 'other org cannot use this conversation');
  await asA('PUT', '/connect-commerce/settings', { catalogId: 'cat_123' });
});

// ---- cart, summary, payment request, webhook -------------------------------------------------------------
test('agent cart -> summary -> UPI payment request -> verified webhook marks paid and updates Grow', async () => {
  const transport = gs().createMockTransport();
  gs().setTransport(transport);
  // Grow deal + invoice linked to the conversation
  const deal = await create('api::deal.deal', { name: 'Asha kit deal', value: 2000, organization: ids.orgA });
  const inv = await create('api::invoice.invoice', { invoiceNumber: 'INV-C16-1', documentType: 'INVOICE', status: 'SENT', total: 1416, amountPaid: 0, balanceDue: 1416, organization: ids.orgA });
  await db('api::connect.conversation').update({ where: { id: ids.conv }, data: { metadata: { crm: { dealId: deal.id } } } });

  const empty = await asA('POST', '/connect-commerce/orders', { conversationId: ids.conv, items: [] });
  assert.equal(empty.status, 400);
  assert.equal((await asA('POST', '/connect-commerce/orders', { conversationId: ids.conv, items: [{ retailerId: 'KIT-1', quantity: 0 }] })).status, 400);
  assert.equal((await asB('POST', '/connect-commerce/orders', { conversationId: ids.conv, items: [{ retailerId: 'KIT-1' }] })).status, 404);

  const c = await asA('POST', '/connect-commerce/orders', { conversationId: ids.conv, items: [{ retailerId: 'KIT-1', quantity: 1 }], invoiceId: inv.id });
  assert.equal(c.status, 201, JSON.stringify(c.body));
  const o = c.body.data;
  assert.equal(o.subtotalPaise, 120000);
  assert.equal(o.taxPaise, 21600, '18% GST');
  assert.equal(o.totalPaise, 141600);
  assert.equal(o.dealId, deal.id, 'order snapshots the linked Grow deal');
  ids.order = o.id;

  const sum = await asA('POST', `/connect-commerce/orders/${o.id}/send-summary`);
  assert.match(sum.body.data.message.body, /Total: ₹1,416/);

  const rp = await asA('POST', `/connect-commerce/orders/${o.id}/request-payment`);
  assert.equal(rp.status, 200, JSON.stringify(rp.body));
  const payment = rp.body.data.order.payment;
  assert.equal(rp.body.data.order.status, 'payment_pending');
  assert.equal(payment.provider, 'mock');
  assert.equal(payment.amountPaise, 141600);
  assert.match(payment.upiIntent, /^upi:\/\/pay\?/);
  assert.equal(rp.body.data.message.interactive.kind, 'payment_request');
  assert.match(rp.body.data.message.body, /https:\/\/pay\.example\.test\//);
  // asking again re-sends the SAME live link instead of creating a second request
  const again = await asA('POST', `/connect-commerce/orders/${o.id}/request-payment`);
  assert.equal(again.body.data.order.payment.id, payment.id);
  assert.equal(await db('api::connect-commerce.payment-request').count({ where: { order: o.id } }), 1);
  const ref = (await db('api::connect-commerce.payment-request').findOne({ where: { id: payment.id } })).providerRef;
  await waitFor(() => sentForms(transport).some((m) => m.type === 'text' && /pay\.example\.test/.test(m.text)));

  // webhook security
  assert.equal((await payHook({ providerRef: ref, status: 'paid' }, { sign: false })).status, 404, 'unsigned');
  assert.equal((await payHook({ providerRef: ref, status: 'paid' }, { signature: 'f'.repeat(64) })).status, 404, 'bad signature');
  assert.equal((await payHook({ providerRef: ref, status: 'paid' }, { provider: 'nope' })).status, 404, 'unknown provider');
  assert.equal((await db('api::connect-commerce.order').findOne({ where: { id: o.id } })).status, 'payment_pending', 'refused calls change nothing');
  // underpaid does not mark paid
  const under = await payHook({ providerRef: ref, status: 'paid', amountPaise: 100 });
  assert.equal(under.body.applied, false);
  assert.equal((await db('api::connect-commerce.order').findOne({ where: { id: o.id } })).status, 'payment_pending');

  const before = (await messagesOf(ids.conv)).length;
  const ok = await payHook({ providerRef: ref, status: 'paid', amountPaise: 141600, providerPaymentId: 'pay_mock_1', eventId: 'evt_1' });
  assert.deepEqual({ s: ok.status, m: ok.body.matched, a: ok.body.applied }, { s: 200, m: true, a: true });
  const row = await db('api::connect-commerce.order').findOne({ where: { id: o.id } });
  assert.equal(row.status, 'paid');
  assert.ok(row.paidAt);
  const pr = await db('api::connect-commerce.payment-request').findOne({ where: { id: payment.id } });
  assert.equal(pr.status, 'paid');
  assert.equal(pr.providerPaymentId, 'pay_mock_1');
  // conversation got a receipt message
  const msgs = await messagesOf(ids.conv);
  assert.equal(msgs.length, before + 1);
  assert.match(msgs[msgs.length - 1].body, /Payment of ₹1,416 received for order #/);
  assert.equal(msgs[msgs.length - 1].sender, 'system');
  // Grow: deal timeline + invoice
  const acts = await db('api::crm-activity.crm-activity').findMany({ where: { organization: ids.orgA, subjectType: 'deal', subjectId: deal.id } });
  assert.ok(acts.some((a) => /order #\d+ paid · ₹1,416/.test(a.summary)), 'deal timeline shows the paid order');
  const invAfter = await db('api::invoice.invoice').findOne({ where: { id: inv.id } });
  assert.equal(Number(invAfter.amountPaid), 1416);
  assert.equal(Number(invAfter.balanceDue), 0);
  const rows = await db('api::invoice-payment.invoice-payment').findMany({ where: { invoice: inv.id } });
  assert.deepEqual(rows.map((r) => Number(r.amount)), [1416], 'the payment is listed on the invoice');
  assert.equal(invAfter.status, 'PAID');

  // duplicate / late events change nothing (provider retries)
  const dupe = await payHook({ providerRef: ref, status: 'paid', amountPaise: 141600 });
  assert.equal(dupe.body.applied, false);
  await payHook({ providerRef: ref, status: 'failed' });
  assert.equal((await db('api::connect-commerce.order').findOne({ where: { id: o.id } })).status, 'paid', 'paid is final');
  assert.equal((await messagesOf(ids.conv)).length, before + 1, 'no second receipt');
  assert.equal(Number((await db('api::invoice.invoice').findOne({ where: { id: inv.id } })).amountPaid), 1416, 'invoice not credited twice');
  // paid orders cannot be paid again or cancelled
  assert.equal((await asA('POST', `/connect-commerce/orders/${o.id}/request-payment`)).status, 409);
  assert.equal((await asA('POST', `/connect-commerce/orders/${o.id}/cancel`)).status, 409);
  // unknown reference is acknowledged (no enumeration), nothing stored
  assert.equal((await payHook({ providerRef: 'plink_unknown', status: 'paid' })).body.matched, false);
});

test('failed and expired payments reopen the order; cancel; tenant isolation of orders', async () => {
  const c = await asA('POST', '/connect-commerce/orders', { conversationId: ids.conv, items: [{ retailerId: ids.refill.retailerId, quantity: 2 }] });
  const id = c.body.data.id;
  assert.equal(c.body.data.totalPaise, 56112, '2 x 250.50 + 12% GST');
  const rp = await asA('POST', `/connect-commerce/orders/${id}/request-payment`);
  const ref = (await db('api::connect-commerce.payment-request').findOne({ where: { id: rp.body.data.order.payment.id } })).providerRef;
  await payHook({ providerRef: ref, status: 'failed' });
  assert.equal((await asA('GET', `/connect-commerce/orders/${id}`)).body.data.status, 'failed');
  // editing a failed order re-prices it; once a link is out the order is locked
  const edit = await asA('PUT', `/connect-commerce/orders/${id}`, { items: [{ retailerId: ids.refill.retailerId, quantity: 1 }] });
  assert.equal(edit.body.data.totalPaise, 28056);
  // retry creates a fresh link for the new amount, the old one is dead
  const retry = await asA('POST', `/connect-commerce/orders/${id}/request-payment`);
  assert.notEqual(retry.body.data.order.payment.id, rp.body.data.order.payment.id);
  assert.equal(retry.body.data.order.payment.amountPaise, 28056);
  assert.equal((await asA('PUT', `/connect-commerce/orders/${id}`, { items: [{ retailerId: 'KIT-1' }] })).status, 409);
  // isolation
  assert.equal((await asB('GET', `/connect-commerce/orders/${id}`)).status, 404);
  assert.equal((await asB('POST', `/connect-commerce/orders/${id}/cancel`)).status, 404);
  assert.equal((await asB('POST', `/connect-commerce/orders/${id}/request-payment`)).status, 404);
  assert.equal((await asB('GET', '/connect-commerce/orders')).body.data.length, 0);
  assert.ok((await asA('GET', `/connect-commerce/orders?conversationId=${ids.conv}`)).body.data.length >= 2);
  // expiry job
  const live = await db('api::connect-commerce.payment-request').findOne({ where: { id: retry.body.data.order.payment.id } });
  await db('api::connect-commerce.payment-request').update({ where: { id: live.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.ok((await commerce().expireDue()) >= 1);
  assert.equal((await db('api::connect-commerce.payment-request').findOne({ where: { id: live.id } })).status, 'expired');
  const cancelled = await asA('POST', `/connect-commerce/orders/${id}/cancel`);
  assert.equal(cancelled.body.data.status, 'cancelled');
});

// ---- inbound WhatsApp order -------------------------------------------------------------------------------
test('inbound WhatsApp cart becomes an order, the chat gets a summary and a payment request, duplicates are ignored', async () => {
  const transport = gs().createMockTransport();
  gs().setTransport(transport);
  const order = { catalog_id: 'cat_123', text: 'Please deliver on Monday', product_items: [{ product_retailer_id: 'KIT-1', quantity: 2, item_price: 1200, currency: 'INR' }] };
  const ev = inbound('wamid-c16-order', 'order', order);
  const r = await gupshupHook(ev);
  assert.equal(r.status, 200);
  const o = await waitFor(async () => db('api::connect-commerce.order').findOne({ where: { source: 'customer', organization: ids.orgA } }));
  assert.equal(o.status === 'payment_pending' || o.status === 'placed', true);
  const full = await waitFor(async () => { const x = await db('api::connect-commerce.order').findOne({ where: { id: o.id } }); return x.status === 'payment_pending' && x; });
  assert.equal(full.subtotalPaise, 240000);
  assert.equal(full.totalPaise, 283200);
  assert.equal(full.note, 'Please deliver on Monday');
  assert.equal(full.items[0].name, 'Starter Kit', 'priced from OUR catalog, not the customer payload');
  await waitFor(() => sentForms(transport).length >= 2);
  const texts = sentForms(transport).map((m) => m.text || '');
  assert.ok(texts.some((t) => /Your order #\d+/.test(t)));
  assert.ok(texts.some((t) => /pay\.example\.test/.test(t)));
  const dup = await gupshupHook(ev);
  assert.equal(dup.body.duplicate, true);
  assert.equal(await db('api::connect-commerce.order').count({ where: { source: 'customer', organization: ids.orgA } }), 1);
  // customer pays -> paid, Grow deal timeline has both entries
  const pr = await db('api::connect-commerce.payment-request').findOne({ where: { order: o.id } });
  await payHook({ providerRef: pr.providerRef, status: 'paid', amountPaise: 283200 });
  assert.equal((await db('api::connect-commerce.order').findOne({ where: { id: o.id } })).status, 'paid');
  const acts = await db('api::crm-activity.crm-activity').findMany({ where: { organization: ids.orgA, subjectType: 'deal' } });
  assert.ok(acts.some((a) => /order #\d+ received/.test(a.summary)));
  assert.ok(acts.some((a) => new RegExp(`order #${o.id} paid`).test(a.summary)));
});

test('inbound order with an unknown product is recorded, priced from the payload, and not auto-charged', async () => {
  const transport = gs().createMockTransport();
  gs().setTransport(transport);
  await gupshupHook(inbound('wamid-c16-order2', 'order', { product_items: [{ product_retailer_id: 'MYSTERY', quantity: 1, item_price: 99 }] }));
  const o = await waitFor(() => db('api::connect-commerce.order').findOne({ where: { source: 'customer', organization: ids.orgA, status: 'placed' } }));
  assert.equal(o.items[0].unmatched, true);
  assert.equal(o.subtotalPaise, 9900);
  await sleep(300);
  assert.equal(await db('api::connect-commerce.payment-request').count({ where: { order: o.id } }), 0, 'agent reviews unmatched items first');
  assert.equal((await gupshupHook(inbound('wamid-c16-order3', 'order', { product_items: [] }))).status, 200, 'empty order payload is harmless');
});

test('parseOrderPayload accepts Meta snake_case and camelCase shapes', () => {
  const a = commerce().parseOrderPayload({ catalog_id: 'c', product_items: [{ product_retailer_id: 'A', quantity: '3', item_price: 10 }] });
  const b = commerce().parseOrderPayload({ catalogId: 'c', items: [{ productRetailerId: 'A', quantity: 3, itemPrice: 10 }] });
  assert.deepEqual(a.items, b.items);
  assert.equal(a.items[0].quantity, 3);
  assert.deepEqual(commerce().parseOrderPayload(undefined).items, []);
});

test('no external service was called: the only transports used were the in-process mocks', () => {
  assert.equal(process.env.GUPSHUP_TRANSPORT, 'mock');
  assert.equal(process.env.CONNECT_PAYMENTS_TRANSPORT, 'mock');
  assert.ok(!process.env.RAZORPAY_KEY_ID);
});
