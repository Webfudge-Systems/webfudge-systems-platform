'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// Which apps the organization owns is decided per test, not by a real subscription.
process.env.PLATFORM_MODE = 'saas';
const saasAccess = require('../src/utils/saas-access');
saasAccess.getOrgAccess = async (strapi) => Object.fromEntries(strapi.slugs.map((slug) => [slug, { access: 'full' }]));
const { listCustomers, loadCustomer, saveCustomer, linkParty } = require('../src/utils/invoice-customers');
const { mergeInvoiceItems, repairZeroTotals } = require('../src/utils/invoice-items-merge');
const { createInvoiceFromQuote, billableLines } = require('../src/utils/quote-invoice');

const CUSTOMER = 'api::invoice-customer.invoice-customer';
const CLIENT = 'api::client-account.client-account';
const PRODUCT = 'api::crm-product.crm-product';
const ITEM = 'api::invoice-item.invoice-item';
const INVOICE = 'api::invoice.invoice';

/** Small in-memory store with the few filters these helpers use. */
function store(seed, slugs = ['crm', 'invoice']) {
  const t = { [CUSTOMER]: [], [CLIENT]: [], [PRODUCT]: [], [ITEM]: [], [INVOICE]: [], 'api::contact.contact': [], ...seed };
  const out = (uid, r) => {
    if (!r) return r;
    const row = { ...r, organization: { id: r.organization?.id ?? r.organization } };
    if (uid === CUSTOMER) row.clientAccount = t[CLIENT].find((c) => c.id === r.clientAccount) || null;
    return row;
  };
  const match = (r, f) => Object.entries(f).every(([k, v]) => {
    if (v && typeof v === 'object') return true;
    const have = r[k] && typeof r[k] === 'object' ? r[k].id : r[k];
    return have === v;
  });
  const entityService = {
    async findMany(uid, { filters = {}, limit } = {}) { return (t[uid] || []).filter((r) => match(r, filters)).slice(0, limit).map((r) => out(uid, r)); },
    async findOne(uid, id) { return out(uid, t[uid].find((r) => r.id === id)) || null; },
    async create(uid, { data }) { const row = { id: 100 + t[uid].length, ...data }; t[uid].push(row); return out(uid, row); },
    async update(uid, id, { data }) { const row = t[uid].find((r) => r.id === id); Object.assign(row, data); return out(uid, row); },
  };
  return { t, slugs, entityService };
}

const client = (id, companyName, organization = 1, x = {}) => ({ id, companyName, organization, status: 'ACTIVE', ...x });

test('with Grow, its clients are in the customer list once', async () => {
  const s = store({ [CLIENT]: [client(1, 'Urban Loft'), client(2, 'Karma'), client(9, 'Other org', 2)], [CUSTOMER]: [{ id: 5, name: 'Ramesh', organization: 1, status: 'ACTIVE' }, { id: 6, name: 'Karma', clientAccount: 2, organization: 1, status: 'ACTIVE' }] });
  const { apps, data } = await listCustomers(s, 1);
  assert.equal(apps.grow, true);
  assert.deepEqual(data.map((c) => c.id).sort(), ['5', '6', 'client-1']);
  assert.equal(data.find((c) => c.id === '6').isClient, true);
});

test('a client is shown with their contact person', async () => {
  const s = store({ [CLIENT]: [client(1, 'Urban Loft')], 'api::contact.contact': [{ id: 1, firstName: 'Ravi', clientAccount: { id: 1 } }, { id: 2, firstName: 'Nayla', lastName: 'Desai', isPrimaryContact: true, clientAccount: { id: 1 } }] });
  assert.equal((await listCustomers(s, 1)).data[0].name, 'Nayla Desai');
});

test('without Grow, only customers are listed', async () => {
  const s = store({ [CLIENT]: [client(1, 'Urban Loft')], [CUSTOMER]: [{ id: 5, name: 'Ramesh', organization: 1, status: 'ACTIVE' }] }, ['invoice']);
  const { apps, data } = await listCustomers(s, 1);
  assert.equal(apps.grow, false);
  assert.deepEqual(data.map((c) => c.id), ['5']);
});

test('a new customer becomes a client only when asked', async () => {
  const s = store({});
  const plain = await saveCustomer(s, 1, 7, null, { company: 'Walk in', addAsClient: false });
  assert.equal(plain.data.isClient, false);
  assert.equal(s.t[CLIENT].length, 0);
  const both = await saveCustomer(s, 1, 7, null, { company: 'Acme', name: 'Asha', email: 'asha@acme.test', addAsClient: true });
  assert.equal(both.data.isClient, true);
  assert.equal(s.t[CLIENT][0].companyName, 'Acme');
  assert.equal(s.t[CLIENT][0].organization, 1);
});

test('editing a client from Invoice updates the client in Grow, without wiping its details', async () => {
  const s = store({ [CLIENT]: [client(1, 'Urban Loft', 1, { email: 'old@urban.test', phone: '123' })] });
  const found = await loadCustomer(s, 1, 'client-1');
  const r = await saveCustomer(s, 1, 7, found, { company: 'Urban Loft', email: 'new@urban.test', phone: '' });
  assert.equal(r.data.clientId, 1);
  assert.equal(s.t[CLIENT][0].email, 'new@urban.test');
  assert.equal(s.t[CLIENT][0].phone, '123');
});

test('ids from another organization are not found', async () => {
  const s = store({ [CLIENT]: [client(9, 'Other', 2)], [CUSTOMER]: [{ id: 8, name: 'Other', organization: 2 }] });
  assert.equal(await loadCustomer(s, 1, 'client-9'), null);
  assert.equal(await loadCustomer(s, 1, '8'), null);
  assert.match(await linkParty(s, 1, { customer: 'client-9' }), /no longer exists/);
});

test('an invoice points at the customer and the client', async () => {
  const s = store({ [CLIENT]: [client(2, 'Karma')], [CUSTOMER]: [{ id: 6, name: 'Karma', clientAccount: 2, organization: 1 }] });
  const data = { customer: '6' };
  assert.equal(await linkParty(s, 1, data), null);
  assert.deepEqual(data, { customer: 6, clientAccount: 2 });
});

test('old invoice items move into the product list once', async () => {
  const s = store({ [PRODUCT]: [{ id: 1, name: 'Design', organization: 1 }], [ITEM]: [{ id: 1, name: 'Design', rate: 5, status: 'ACTIVE', organization: 1 }, { id: 2, name: 'Photos', rate: 900, taxRate: 18, status: 'ACTIVE', organization: 1 }] });
  assert.equal(await mergeInvoiceItems(s), 1);
  assert.equal(await mergeInvoiceItems(s), 0);
  assert.deepEqual(s.t[PRODUCT].map((p) => p.name), ['Design', 'Photos']);
  assert.ok(s.t[ITEM].every((i) => i.status === 'ARCHIVED'));
});

test('an invoice made in Grow and stored with a zero total is repaired', async () => {
  const s = store({ [INVOICE]: [{ id: 1, total: 0, lineItems: [{ name: 'A', qty: '2', rate: '100', gstRate: 18 }], organization: 1 }] });
  assert.equal(await repairZeroTotals(s), 1);
  assert.equal(s.t[INVOICE][0].total, 236);
});

test('a proposal priced by parts can be invoiced', () => {
  const lines = billableLines({ modules: [{ name: 'Design', price: '60000' }, { name: 'Free call', price: '0' }] });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].unitPrice, 60000);
  assert.equal(typeof createInvoiceFromQuote, 'function');
});
