'use strict';

process.env.PLATFORM_MODE = 'saas';
process.env.META_TOKEN_ENCRYPTION_KEY = 'unit-test-key';
process.env.META_APP_SECRET = 'unit-secret';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const capi = require('../../src/utils/meta-capi');
const { encryptToken, decryptToken } = require('../../src/utils/meta-lead-ads');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const TOKEN = 'EAAB-super-secret-capi-token';

/** Minimal in-memory entityService; supports the filters meta-capi uses (organization, eventId, status). */
function fakeStrapi({ contacts = [], leads = {}, conn = null } = {}) {
  const tables = { events: [], seq: 0 };
  const logs = [];
  const match = (row, filters = {}) =>
    Object.entries(filters).every(([k, v]) => {
      if (k === 'organization') return Number(row.organization?.id ?? row.organization) === Number(v);
      return row[k] === v;
    });
  const strapi = {
    log: { warn: (m) => logs.push(m), info: () => {}, error: (m) => logs.push(m) },
    entityService: {
      async findMany(uid, o = {}) {
        if (uid.includes('crm-capi-event')) return tables.events.filter((r) => match(r, o.filters)).slice(0, o.limit || 100);
        if (uid.includes('crm-meta-connection')) return conn ? [conn] : [];
        if (uid.includes('contact')) return contacts;
        return [];
      },
      async findOne(uid, id) {
        if (uid.includes('lead-company')) return leads[id] || null;
        return tables.events.find((r) => r.id === Number(id)) || null;
      },
      async create(uid, { data }) {
        const row = { id: ++tables.seq, createdAt: new Date().toISOString(), ...data };
        tables.events.push(row);
        return row;
      },
      async update(uid, id, { data }) {
        const row = tables.events.find((r) => r.id === Number(id));
        Object.assign(row, data);
        return row;
      },
    },
  };
  return { strapi, tables, logs };
}

function connection(over = {}) {
  return {
    id: 1,
    organization: { id: 7 },
    userTokenEnc: 'x',
    capiEnabled: true,
    capiPixelId: '123456789012345',
    capiTokenEnc: encryptToken(TOKEN),
    capiCurrency: 'INR',
    capiTestEventCode: 'TEST123',
    capiMapping: { QUALIFIED: 'QualifiedLead', LOST: 'JunkLead', 'deal.won': 'Purchase' },
    ...over,
  };
}

const lead = { id: 11, organization: { id: 7 }, metaLeadId: 'L-999', status: 'QUALIFIED', email: ' Ravi.K@Example.COM ', phone: '098765 43210', city: 'Pune', state: 'MH', zipCode: '411 001', country: 'IN' };
const contact = { firstName: 'Ravi', lastName: 'Kumar', email: 'ravi.k@example.com', phone: '+91 98765 43210' };

function mockFetch(responder) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url: String(url), init, body: init?.body ? JSON.parse(init.body) : null });
    return (responder && responder(calls.length)) || { ok: true, status: 200, json: async () => ({ events_received: 1, fbtrace_id: 'TR1' }) };
  };
  fn.calls = calls;
  return fn;
}
const metaError = (status, code, message) => ({ ok: false, status, json: async () => ({ error: { message, code, type: 'OAuthException', fbtrace_id: 'ERR1' } }) });

test.afterEach(() => capi.setFetchImpl(null));

test('hashing follows Meta normalisation rules', () => {
  assert.equal(capi.hashEmail('  Test@Example.COM '), sha('test@example.com'));
  assert.equal(capi.hashEmail('not-an-email'), null);
  assert.equal(capi.hashPhone('098765 43210'), sha('919876543210'));
  assert.equal(capi.hashPhone('+91 98765-43210'), sha('919876543210'));
  assert.equal(capi.hashPhone('12'), null);
  assert.equal(capi.hashText(' Ravi '), sha('ravi'));
  assert.equal(capi.hashText("O'Brien-Smith"), sha('obriensmith'));
  assert.equal(capi.hashZip('411 001'), sha('411001'));
  assert.equal(capi.hashCountry('IN'), sha('in'));
  assert.equal(capi.hashCountry('India'), null);
});

test('buildUserData hashes PII, keeps the Meta lead id raw, and reports match keys only', () => {
  const { userData, matchKeys } = capi.buildUserData(lead, contact);
  assert.deepEqual(userData.em, [sha('ravi.k@example.com')]);
  assert.deepEqual(userData.ph, [sha('919876543210')]);
  assert.deepEqual(userData.fn, [sha('ravi')]);
  assert.equal(userData.lead_id, 'L-999');
  assert.ok(matchKeys.includes('em') && matchKeys.includes('lead_id'));
  assert.ok(!JSON.stringify(userData).includes('ravi.k@example.com'));
});

test('buildEvent: CRM event shape, value only when given', () => {
  const e = capi.buildEvent({ eventName: 'Purchase', eventId: 'e1', userData: {}, time: 1_700_000_000_500, value: 25000, currency: 'INR' });
  assert.equal(e.action_source, 'system_generated');
  assert.equal(e.event_time, 1_700_000_000);
  assert.deepEqual(e.custom_data, { event_source: 'crm', lead_event_source: 'Webfudge Grow', value: 25000, currency: 'INR' });
  assert.equal(capi.buildEvent({ eventName: 'QualifiedLead', eventId: 'e2', userData: {} }).custom_data.value, undefined);
});

test('settings: token is write-only and encrypted; input validated', () => {
  const ok = capi.parseSettingsInput({ enabled: true, pixelId: '123456789012345', accessToken: TOKEN, mapping: { QUALIFIED: 'QualifiedLead', LOST: '' } });
  assert.ok(ok.data.capiTokenEnc && !ok.data.capiTokenEnc.includes(TOKEN));
  assert.equal(decryptToken(ok.data.capiTokenEnc), TOKEN);
  assert.deepEqual(ok.data.capiMapping, { QUALIFIED: 'QualifiedLead' });
  assert.ok(capi.parseSettingsInput({ pixelId: 'abc' }).error);
  assert.ok(capi.parseSettingsInput({ mapping: { QUALIFIED: '<script>' } }).error);
  assert.ok(capi.parseSettingsInput({ currency: 'rupees' }).error);
  const pub = capi.publicSettings(connection(), [{ key: 'QUALIFIED' }]);
  assert.equal(pub.hasToken, true);
  assert.ok(!JSON.stringify(pub).includes(TOKEN) && !JSON.stringify(pub).includes('capiTokenEnc'));
});

test('qualifying a Meta lead sends the mapped event (mocked Graph) and logs it', async () => {
  const f = mockFetch();
  capi.setFetchImpl(f);
  const { strapi, tables } = fakeStrapi({ conn: connection(), contacts: [contact] });
  const r = await capi.onLeadUpdated(strapi, { orgId: 7, before: { ...lead, status: 'NEW' }, after: lead });
  assert.equal(r.status, 'sent');
  assert.equal(f.calls.length, 1);
  const call = f.calls[0];
  assert.match(call.url, /^https:\/\/graph\.facebook\.com\/v[\d.]+\/123456789012345\/events\?/);
  assert.equal(call.init.method, 'POST');
  assert.equal(call.body.data[0].event_name, 'QualifiedLead');
  assert.equal(call.body.data[0].user_data.lead_id, 'L-999');
  assert.equal(call.body.test_event_code, undefined); // real events never carry the test code
  assert.ok(!call.init.body.includes('ravi.k@example.com') && !call.init.body.includes('98765'));
  assert.equal(tables.events[0].status, 'sent');
  assert.equal(tables.events[0].fbtraceId, 'TR1');
});

test('deal won sends the deal value; lost lead sends the junk event', async () => {
  const f = mockFetch();
  capi.setFetchImpl(f);
  const { strapi } = fakeStrapi({ conn: connection(), leads: { 11: lead }, contacts: [contact] });
  const won = await capi.onDealUpdated(strapi, { orgId: 7, before: { id: 5, stage: 'negotiation', leadCompany: { id: 11 } }, after: { id: 5, stage: 'won', value: 125000 } });
  assert.equal(won.status, 'sent');
  assert.equal(f.calls[0].body.data[0].event_name, 'Purchase');
  assert.equal(f.calls[0].body.data[0].custom_data.value, 125000);
  assert.equal(f.calls[0].body.data[0].custom_data.currency, 'INR');
  const lost = await capi.onLeadUpdated(strapi, { orgId: 7, before: { ...lead, status: 'NEW' }, after: { ...lead, status: 'LOST' } });
  assert.equal(lost.status, 'sent');
  assert.equal(f.calls[1].body.data[0].event_name, 'JunkLead');
});

test('idempotent: same lead + trigger is never sent twice', async () => {
  const f = mockFetch();
  capi.setFetchImpl(f);
  const { strapi, tables } = fakeStrapi({ conn: connection(), contacts: [contact] });
  const args = { orgId: 7, before: { ...lead, status: 'NEW' }, after: lead };
  await capi.onLeadUpdated(strapi, args);
  const again = await capi.onLeadUpdated(strapi, args);
  assert.equal(again.status, 'duplicate');
  assert.equal(f.calls.length, 1);
  assert.equal(tables.events.length, 1);
});

test('skips: non-Meta lead, status unchanged, unmapped status, disabled, other org', async () => {
  const f = mockFetch();
  capi.setFetchImpl(f);
  const base = { orgId: 7, before: { ...lead, status: 'NEW' }, after: lead };
  let s = fakeStrapi({ conn: connection(), contacts: [contact] });
  assert.equal(await capi.onLeadUpdated(s.strapi, { ...base, after: { ...lead, metaLeadId: null } }), null);
  assert.equal(await capi.onLeadUpdated(s.strapi, { ...base, before: lead }), null);
  assert.equal((await capi.onLeadUpdated(s.strapi, { ...base, after: { ...lead, status: 'CONTACTED' } })).status, 'not_mapped');
  s = fakeStrapi({ conn: connection({ capiEnabled: false }) });
  assert.equal(await capi.onLeadUpdated(s.strapi, base), null);
  s = fakeStrapi({ conn: null });
  assert.equal(await capi.onLeadUpdated(s.strapi, base), null);
  s = fakeStrapi({ conn: connection(), leads: { 11: { ...lead, organization: { id: 99 } } } });
  assert.equal(await capi.onDealUpdated(s.strapi, { orgId: 7, before: { stage: 'x', leadCompany: { id: 11 } }, after: { id: 5, stage: 'won', value: 1 } }), null);
  assert.equal(f.calls.length, 0);
});

test('failures: transient → retry then sent; auth error → failed, no token leak', async () => {
  let f = mockFetch((n) => (n === 1 ? metaError(500, 2, 'Service temporarily unavailable') : undefined));
  capi.setFetchImpl(f);
  let s = fakeStrapi({ conn: connection(), contacts: [contact] });
  let r = await capi.onLeadUpdated(s.strapi, { orgId: 7, before: { ...lead, status: 'NEW' }, after: lead });
  assert.equal(r.status, 'retry');
  assert.equal(await capi.retryDue({ ...s.strapi, entityService: { ...s.strapi.entityService, findMany: async (uid, o) => (uid.includes('crm-capi-event') ? s.tables.events.filter((x) => x.status === 'retry') : s.strapi.entityService.findMany(uid, o)) } }), 1);
  assert.equal(s.tables.events[0].status, 'sent');
  assert.equal(s.tables.events[0].attempts, 2);

  f = mockFetch(() => metaError(400, 190, 'Invalid OAuth access token'));
  capi.setFetchImpl(f);
  s = fakeStrapi({ conn: connection(), contacts: [contact] });
  r = await capi.onLeadUpdated(s.strapi, { orgId: 7, before: { ...lead, status: 'NEW' }, after: lead });
  assert.equal(r.status, 'failed');
  const row = s.tables.events[0];
  assert.match(row.error, /access token/);
  assert.ok(!JSON.stringify(row).includes(TOKEN) && !s.logs.join(' ').includes(TOKEN));
});

test('test event goes out with the test event code only', async () => {
  const f = mockFetch();
  capi.setFetchImpl(f);
  const { strapi, tables } = fakeStrapi({ conn: connection() });
  const row = await capi.sendTestEvent(strapi, connection(), 7);
  assert.equal(row.status, 'sent');
  assert.equal(f.calls[0].body.test_event_code, 'TEST123');
  assert.equal(tables.events[0].testMode, true);
  await assert.rejects(capi.sendTestEvent(strapi, connection({ capiTestEventCode: null }), 7), /test event code/);
});

test('publicEvent never exposes payload or hashes', () => {
  const pub = capi.publicEvent({ id: 1, eventName: 'QualifiedLead', status: 'sent', payload: { user_data: { em: ['abc'] } }, matchKeys: ['em'] });
  assert.equal(pub.payload, undefined);
  assert.ok(!JSON.stringify(pub).includes('abc'));
});
