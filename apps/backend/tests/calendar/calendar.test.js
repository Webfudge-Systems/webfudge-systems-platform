'use strict';

/**
 * G9 calendar sync + booking-page calendar integration, over HTTP against a real Strapi on a
 * throwaway SQLite database. MOCK calendar providers only: global fetch refuses every non-local
 * URL, so a test run can never reach Google or Microsoft.
 *   npm run test:calendar   (from apps/backend)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-calendar-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', BOOKING_IP_LIMIT_PER_MIN: '500',
  CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
  GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', PUBLIC_URL: 'https://api.example.test', CRM_APP_URL: 'https://grow.example.test',
  EMAIL_TRACKING_SECRET: 'tracking-secret-for-tests',
});
for (const k of ['RESEND_API_KEY', 'REDIS_URL', 'MS_CLIENT_ID', 'MS_CLIENT_SECRET']) delete process.env[k];

const realFetch = globalThis.fetch;
globalThis.fetch = (url) => {
  if (!/^http:\/\/127\.0\.0\.1[:/]/.test(String(url))) throw new Error(`blocked outbound request in test: ${url}`);
  return realFetch(url);
};
const localFetch = realFetch;

let app; let base; let svc; let P; let setAdapter;
const ids = {};
const realLog = console.log;
console.log = (...a) => (process.env.TEST_VERBOSE ? realLog(...a) : undefined);

async function api(method, url, { token, body, org, raw, ip } = {}) {
  const res = await localFetch(`${base}/api${url}`, {
    method, redirect: 'manual',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}), ...(ip ? { 'X-Forwarded-For': ip } : {}) },
    body: body && method !== 'GET' ? JSON.stringify(body) : undefined,
  });
  if (raw) return res;
  let json = null; try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
const create = (uid, data) => app.entityService.create(uid, { data });
const as = (k) => ({ token: ids[`jwt${k}`], org: ids[`org${k}`] });
const LEAD = 'api::lead-company.lead-company';
const MEETING = 'api::meeting.meeting';
const ACC = 'api::crm-calendar.crm-calendar-account';
const LINK = 'api::crm-calendar.crm-calendar-event';
const ACT = 'api::crm-activity.crm-activity';
const HOUR = 3600e3;
const inDays = (d, h = 10) => { const t = new Date(Date.now() + d * 24 * HOUR); t.setUTCHours(h, 0, 0, 0); return t; };

/** In-memory calendar: records every call, nothing leaves the process. */
function mockCalendar(provider = 'google') {
  const m = {
    provider, events: new Map(), calls: [], busy: [], failFree: false, fullWindow: false, n: 0, failCreate: false, authDead: false,
    authUrl: ({ state }) => `https://mock-provider.test/auth?state=${encodeURIComponent(state)}`,
    async exchangeCode() { return { accessToken: 'at-1', refreshToken: 'rt-1', expiresAt: new Date(Date.now() + HOUR).toISOString(), email: `${provider}-rep@corp.test` }; },
    async refresh() {
      if (m.authDead) throw new (require('../../src/utils/email-sync/providers').ProviderError)('invalid_grant', { status: 400, authError: true });
      return { accessToken: 'at-2', refreshToken: 'rt-1', expiresAt: new Date(Date.now() + HOUR).toISOString() };
    },
    async freeBusy() { m.calls.push(['freeBusy']); if (m.failFree) throw new Error('calendar down'); return m.busy; },
    async listEvents() { m.calls.push(['list']); return { events: [...m.events.values()].filter((e) => !m.fullWindow || e.status !== 'cancelled'), cursor: new Date().toISOString(), fullWindow: m.fullWindow }; },
    async createEvent({ event }) {
      if (m.failCreate) throw new Error('calendar down');
      m.n += 1; const id = `ev${m.n}`;
      m.events.set(id, { id, title: event.title, description: event.description, location: event.location, start: event.start, end: event.end, status: 'confirmed', attendees: event.attendees, organizerEmail: '', updatedAt: new Date().toISOString(), joinUrl: event.addVideoLink ? 'https://meet.test/abc' : null });
      m.calls.push(['create', event]);
      return { externalId: id, joinUrl: event.addVideoLink ? 'https://meet.test/abc' : null };
    },
    async updateEvent({ externalId, event }) { m.calls.push(['update', event]); Object.assign(m.events.get(externalId), { title: event.title, start: event.start, end: event.end, location: event.location }); return { externalId, joinUrl: null }; },
    async deleteEvent({ externalId }) { m.calls.push(['delete', externalId]); const e = m.events.get(externalId); if (e) e.status = 'cancelled'; },
  };
  return m;
}
const kinds = (m) => m.calls.map((c) => c[0]);
let cal;

async function connect(k, provider, mock) {
  setAdapter(provider, mock);
  const c = await api('POST', '/crm-calendar/connect', { ...as(k), body: { provider } });
  const state = new URL(c.body.data.url).searchParams.get('state');
  const r = await api('GET', `/crm-calendar/oauth/callback/${provider}?code=the-code&state=${encodeURIComponent(state)}`, { raw: true });
  assert.equal(r.status, 302);
  return r.headers.get('location');
}
const accountOf = async (k, provider = 'google') =>
  (await app.entityService.findMany(ACC, { filters: { user: ids[`user${k}`], provider }, populate: { organization: true, user: true }, limit: 1 }))[0];
const sync = async (k, provider = 'google') => svc.syncAccount(app, await accountOf(k, provider));

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  svc = require('../../src/utils/calendar-sync/service');
  P = require('../../src/utils/calendar-sync/providers');
  setAdapter = P.setAdapter;

  const { addMember } = require('../../src/utils/saas-org');
  const [crmApp] = await app.entityService.findMany('api::app.app', { filters: { slug: 'crm' }, limit: 1 });
  const user = (name) => app.plugin('users-permissions').service('user').add({ username: `${name}${Date.now()}`, email: `${name.toLowerCase()}@cal.test`, firstName: name, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `cal-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    await create('api::subscription.subscription', { organization: org.id, app: crmApp.id, status: 'active', planCode: 'free', startDate: new Date() });
    const u = await user(`Rep${key}`);
    ids[`user${key}`] = u.id;
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  const lead = async (org, user, name, email) => {
    const lc = await create(LEAD, { companyName: name, email, organization: org, assignedTo: user });
    await create('api::contact.contact', { firstName: 'Priya', lastName: name, email, leadCompany: lc.id, organization: org });
    return lc.id;
  };
  ids.lead1 = await lead(ids.orgA, ids.userA, 'Acme', 'priya@acme.test');
  ids.lead2 = await lead(ids.orgA, ids.userA, 'Globex', 'priya@globex.test');
  ids.leadB = await lead(ids.orgB, ids.userB, 'Umbrella', 'priya@umbrella.test');
});

after(async () => {
  console.log = realLog;
  globalThis.fetch = realFetch;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

// ─── provider request shapes (fake fetch, no network) ───────────────────────

test('adapters: Google and Outlook calls go to the right hosts with the right scopes and bodies', async () => {
  const seen = [];
  const fetchImpl = async (url, opts = {}) => {
    seen.push({ url: String(url), method: opts.method || 'GET', body: opts.body });
    const u = String(url);
    const json = (o) => ({ ok: true, status: 200, text: async () => JSON.stringify(o) });
    if (u.includes('/freeBusy')) return json({ calendars: { primary: { busy: [{ start: '2026-12-14T10:00:00Z', end: '2026-12-14T11:00:00Z' }] } } });
    if (u.includes('calendarView')) return json({ value: [
      { id: 'o1', subject: 'Busy', start: { dateTime: '2026-12-14T10:00:00.0000000' }, end: { dateTime: '2026-12-14T11:00:00.0000000' }, showAs: 'busy', isCancelled: false, attendees: [], organizer: {} },
      { id: 'o2', subject: 'Free', start: { dateTime: '2026-12-14T12:00:00.0000000' }, end: { dateTime: '2026-12-14T13:00:00.0000000' }, showAs: 'free', isCancelled: false, attendees: [], organizer: {} },
    ] });
    if (u.includes('/events') && (opts.method || 'GET') === 'POST') return json({ id: 'new1', hangoutLink: 'https://meet.google.com/x' });
    return json({});
  };
  const cfg = require('../../src/utils/email-sync/config').emailConfig();
  const g = P.googleCalendarAdapter({ fetchImpl, cfg });
  const url = new URL(g.authUrl({ state: 's1' }));
  assert.equal(url.host, 'accounts.google.com');
  assert.match(url.searchParams.get('scope'), /calendar\.events/);
  assert.match(url.searchParams.get('scope'), /calendar\.freebusy/);
  assert.equal(url.searchParams.get('redirect_uri'), 'https://api.example.test/api/crm-calendar/oauth/callback/google');
  assert.deepEqual(await g.freeBusy({ accessToken: 't', from: new Date(), to: new Date() }), [{ start: '2026-12-14T10:00:00.000Z', end: '2026-12-14T11:00:00.000Z' }]);
  const made = await g.createEvent({ accessToken: 't', event: { title: 'Intro', start: '2026-12-14T10:00:00Z', end: '2026-12-14T10:30:00Z', attendees: ['a@b.co'], addVideoLink: true, notify: true } });
  assert.deepEqual(made, { externalId: 'new1', joinUrl: 'https://meet.google.com/x' });
  const post = seen.find((s) => s.method === 'POST' && s.url.includes('/events'));
  assert.match(post.url, /sendUpdates=all/);
  assert.match(post.url, /conferenceDataVersion=1/);
  assert.equal(JSON.parse(post.body).attendees[0].email, 'a@b.co');

  const o = P.outlookCalendarAdapter({ fetchImpl, cfg: { ...cfg, microsoft: { clientId: 'm', clientSecret: 's', tenant: 'common' } } });
  assert.match(o.authUrl({ state: 's' }), /^https:\/\/login\.microsoftonline\.com\/common\/oauth2\/v2\.0\/authorize/);
  assert.match(new URL(o.authUrl({ state: 's' })).searchParams.get('scope'), /Calendars\.ReadWrite/);
  const busy = await o.freeBusy({ accessToken: 't', from: new Date(), to: new Date() });
  assert.deepEqual(busy, [{ start: '2026-12-14T10:00:00.000Z', end: '2026-12-14T11:00:00.000Z' }], 'free events do not block booking');
  assert.ok(seen.every((s) => /^https:\/\/(www\.googleapis\.com|graph\.microsoft\.com|login\.microsoftonline\.com|accounts\.google\.com|oauth2\.googleapis\.com|openidconnect\.googleapis\.com)\//.test(s.url)));
});

// ─── connect / callback ─────────────────────────────────────────────────────

test('anonymous callers are refused on user routes; the callback is public but needs a signed state', async () => {
  for (const [m, p] of [['GET', '/crm-calendar/status'], ['POST', '/crm-calendar/connect'], ['POST', '/crm-calendar/sync'], ['GET', '/crm-calendar/timeline?leadCompanyId=1'], ['DELETE', '/crm-calendar/accounts/1']]) {
    const r = await api(m, p, { body: {} });
    assert.ok([401, 403].includes(r.status), `${m} ${p} -> ${r.status}`);
  }
  const cb = await api('GET', '/crm-calendar/oauth/callback/google?code=x&state=tampered', { raw: true });
  assert.equal(cb.status, 302);
  assert.match(cb.headers.get('location'), /\/settings\/calendar\?calendar=expired/);
});

test('connect: OAuth URL carries a signed calendar state; callback stores ENCRYPTED tokens and never returns them', async () => {
  cal = mockCalendar('google');
  const unconf = await api('POST', '/crm-calendar/connect', { ...as('A'), body: { provider: 'microsoft' } });
  assert.equal(unconf.status, 503, 'Outlook is not configured in this test env');
  const loc = await connect('A', 'google', cal);
  assert.match(loc, /^https:\/\/grow\.example\.test\/settings\/calendar\?calendar=connected/);
  const acc = await accountOf('A');
  assert.equal(acc.provider, 'google');
  assert.equal(acc.email, 'google-rep@corp.test');
  const raw = await app.db.query(ACC).findOne({ where: { id: acc.id } });
  assert.ok(raw.credentialsEnc && !raw.credentialsEnc.includes('rt-1') && !raw.credentialsEnc.includes('at-1'), 'tokens are encrypted at rest');
  const status = await api('GET', '/crm-calendar/status', as('A'));
  assert.equal(status.status, 200);
  assert.equal(status.body.data.accounts.length, 1);
  assert.ok(!JSON.stringify(status.body).includes('rt-1') && !JSON.stringify(status.body).includes('credentialsEnc'));
  const other = await api('GET', '/crm-calendar/status', as('B'));
  assert.equal(other.body.data.accounts.length, 0, 'accounts are per user and org');
});

test('callback refuses a state minted for email sync, and a user who is not in the org', async () => {
  const { signState } = require('../../src/utils/email-sync/config');
  const emailState = signState({ o: ids.orgA, u: ids.userA, p: 'google' }); // no purpose = the G9 mailbox flow
  const a = await api('GET', `/crm-calendar/oauth/callback/google?code=c&state=${encodeURIComponent(emailState)}`, { raw: true });
  assert.match(a.headers.get('location'), /calendar=expired/);
  const stranger = signState({ o: ids.orgA, u: ids.userB, p: 'google', purpose: 'calendar' });
  const b = await api('GET', `/crm-calendar/oauth/callback/google?code=c&state=${encodeURIComponent(stranger)}`, { raw: true });
  assert.match(b.headers.get('location'), /calendar=not_member/);
});

// ─── pull ───────────────────────────────────────────────────────────────────

test('pull: an event with a lead attendee becomes a Grow meeting on that lead; others are ignored; no duplicates', async () => {
  const start = inDays(3, 9);
  const end = new Date(start.getTime() + HOUR);
  cal.events.set('g1', { id: 'g1', title: 'Acme discovery', description: 'agenda', location: '', start: start.toISOString(), end: end.toISOString(), status: 'confirmed', attendees: ['priya@acme.test', 'google-rep@corp.test'], updatedAt: new Date().toISOString(), joinUrl: 'https://meet.test/acme' });
  cal.events.set('g2', { id: 'g2', title: 'Dentist', location: '', start: start.toISOString(), end: end.toISOString(), status: 'confirmed', attendees: ['dentist@clinic.test'], updatedAt: new Date().toISOString() });
  cal.events.set('g3', { id: 'g3', title: 'Cross-tenant', location: '', start: start.toISOString(), end: end.toISOString(), status: 'confirmed', attendees: ['priya@umbrella.test'], updatedAt: new Date().toISOString() });
  const r = await sync('A');
  assert.equal(r.pulled, 1);
  const [m] = await app.entityService.findMany(MEETING, { filters: { organization: ids.orgA, title: 'Acme discovery' }, populate: { leadCompany: true, contact: true, assignedTo: true } });
  assert.ok(m, 'meeting created');
  assert.equal(m.leadCompany.id, ids.lead1);
  assert.ok(m.contact, 'contact matched too');
  assert.equal(m.assignedTo.id, ids.userA);
  assert.equal(m.location, 'https://meet.test/acme');
  assert.equal((await app.entityService.findMany(MEETING, { filters: { title: { $in: ['Dentist', 'Cross-tenant'] } } })).length, 0, 'events not about a CRM record, or about another org\'s lead, are not stored');
  const acts = await app.entityService.findMany(ACT, { filters: { leadCompany: ids.lead1, subjectType: 'meeting' } });
  assert.equal(acts.length, 1, 'shows on the lead timeline');
  const again = await sync('A');
  assert.equal(again.pulled, 0);
  assert.equal((await app.entityService.findMany(MEETING, { filters: { title: 'Acme discovery' } })).length, 1, 'idempotent');
  assert.deepEqual(kinds(cal).filter((k) => k !== 'list'), [], 'pulling never writes to the calendar');
});

test('pull: moving or cancelling the event in the calendar updates the Grow meeting', async () => {
  const [m0] = await app.entityService.findMany(MEETING, { filters: { title: 'Acme discovery' } });
  const moved = new Date(new Date(m0.startTime).getTime() + 2 * HOUR);
  Object.assign(cal.events.get('g1'), { start: moved.toISOString(), end: new Date(moved.getTime() + HOUR).toISOString(), title: 'Acme discovery (moved)' });
  assert.equal((await sync('A')).pulled, 1);
  const m1 = await app.entityService.findOne(MEETING, m0.id);
  assert.equal(new Date(m1.startTime).toISOString(), moved.toISOString());
  assert.equal(m1.title, 'Acme discovery (moved)');
  assert.equal(cal.calls.filter((c) => ['create', 'update', 'delete'].includes(c[0])).length, 0, 'no echo back to the calendar');
  cal.events.get('g1').status = 'cancelled';
  assert.equal((await sync('A')).pulled, 1);
  assert.equal((await app.entityService.findOne(MEETING, m0.id)).status, 'cancelled');
  assert.equal(cal.calls.filter((c) => c[0] === 'delete').length, 0);
});

// ─── push ───────────────────────────────────────────────────────────────────

test('push: a scheduled Grow meeting becomes one calendar event; edits update it; cancelling deletes it; nothing repeats', async () => {
  cal.calls.length = 0;
  const start = inDays(4, 11);
  const meeting = await create(MEETING, {
    title: 'Globex demo', startTime: start.toISOString(), endTime: new Date(start.getTime() + HOUR).toISOString(), status: 'scheduled', location: 'Zoom',
    attendeesMeta: [{ name: 'Priya', email: 'priya@globex.test' }], organizer: ids.userA, assignedTo: ids.userA, leadCompany: ids.lead2, organization: ids.orgA,
  });
  const strangerMeeting = await create(MEETING, { title: 'Other rep meeting', startTime: start.toISOString(), endTime: new Date(start.getTime() + HOUR).toISOString(), status: 'scheduled', organizer: ids.userB, assignedTo: ids.userB, organization: ids.orgB });
  assert.equal((await sync('A')).pushed, 1);
  const created = cal.calls.filter((c) => c[0] === 'create');
  assert.equal(created.length, 1, "only this user's meetings are pushed");
  assert.equal(created[0][1].title, 'Globex demo');
  assert.deepEqual(created[0][1].attendees, ['priya@globex.test']);
  assert.equal(created[0][1].notify, false, 'CRM-created meetings do not email invites on their own');
  const link = (await app.entityService.findMany(LINK, { filters: { meeting: meeting.id }, populate: { organization: true } }))[0];
  assert.equal(link.organization.id, ids.orgA);
  assert.equal(link.origin, 'crm');
  assert.equal((await app.entityService.findMany(LINK, { filters: { meeting: strangerMeeting.id } })).length, 0);

  assert.equal((await sync('A')).pushed, 0, 'second pass is a no-op');
  await app.entityService.update(MEETING, meeting.id, { data: { startTime: new Date(start.getTime() + 3 * HOUR).toISOString(), endTime: new Date(start.getTime() + 4 * HOUR).toISOString() } });
  assert.equal((await sync('A')).pushed, 1);
  assert.equal(cal.calls.filter((c) => c[0] === 'update').length, 1);
  assert.equal(cal.events.get(link.externalId).start, new Date(start.getTime() + 3 * HOUR).toISOString());
  assert.equal((await sync('A')).pushed, 0);

  await app.entityService.update(MEETING, meeting.id, { data: { status: 'cancelled' } });
  assert.equal((await sync('A')).pushed, 1);
  assert.deepEqual(cal.calls.filter((c) => c[0] === 'delete'), [['delete', link.externalId]]);
  assert.equal((await sync('A')).pushed, 0);
  assert.equal((await app.entityService.findOne(MEETING, meeting.id)).status, 'cancelled', 'the meeting stays in Grow');
  ids.pushedMeeting = meeting.id;
});

test('push can be switched off per account, and a meeting pulled from one calendar is not copied elsewhere', async () => {
  const acc = await accountOf('A');
  const off = await api('PUT', `/crm-calendar/accounts/${acc.id}`, { ...as('A'), body: { pushMeetings: false } });
  assert.equal(off.body.data.pushMeetings, false);
  const start = inDays(5, 12);
  await create(MEETING, { title: 'Should stay local', startTime: start.toISOString(), endTime: new Date(start.getTime() + HOUR).toISOString(), status: 'scheduled', organizer: ids.userA, assignedTo: ids.userA, organization: ids.orgA });
  cal.calls.length = 0;
  assert.equal((await sync('A')).pushed, 0);
  assert.equal(cal.calls.filter((c) => c[0] === 'create').length, 0);
  const forbidden = await api('PUT', `/crm-calendar/accounts/${acc.id}`, { ...as('B'), body: { pushMeetings: true } });
  assert.equal(forbidden.status, 404, "another user cannot change someone else's calendar");
  await api('PUT', `/crm-calendar/accounts/${acc.id}`, { ...as('A'), body: { pushMeetings: true } });
  await app.entityService.delete(MEETING, (await app.entityService.findMany(MEETING, { filters: { title: 'Should stay local' } }))[0].id);
});

test('Outlook-style full window: a mapped meeting that vanished from the calendar is cancelled in Grow', async () => {
  const outlook = mockCalendar('microsoft');
  outlook.fullWindow = true;
  const cfgMod = require('../../src/utils/email-sync/config');
  void cfgMod;
  setAdapter('microsoft', outlook);
  // Connect a Microsoft account directly (the OAuth app is not configured in this env, the sync logic is what is under test).
  await svc.saveAccount(app, { orgId: ids.orgB, userId: ids.userB, provider: 'microsoft', tokens: { accessToken: 'a', refreshToken: 'r', expiresAt: new Date(Date.now() + HOUR).toISOString(), email: 'ms-rep@corp.test' } });
  const start = inDays(2, 14);
  const meeting = await create(MEETING, { title: 'Umbrella call', startTime: start.toISOString(), endTime: new Date(start.getTime() + HOUR).toISOString(), status: 'scheduled', attendeesMeta: [{ email: 'priya@umbrella.test' }], organizer: ids.userB, assignedTo: ids.userB, leadCompany: ids.leadB, organization: ids.orgB });
  assert.equal((await sync('B', 'microsoft')).pushed, 2, 'org B rep has two meetings to push (this one and the earlier one)');
  const link = (await app.entityService.findMany(LINK, { filters: { meeting: meeting.id } }))[0];
  outlook.events.delete(link.externalId); // the user deleted it in Outlook
  const r = await sync('B', 'microsoft');
  assert.equal(r.pulled, 1);
  assert.equal((await app.entityService.findOne(MEETING, meeting.id)).status, 'cancelled');
  assert.equal(outlook.calls.filter((c) => c[0] === 'delete').length, 0);
  setAdapter('microsoft', null);
});

test('an expired or revoked login flags the account for reconnecting instead of retrying forever', async () => {
  const acc = await accountOf('A');
  await app.entityService.update(ACC, acc.id, { data: { tokenExpiresAt: new Date(Date.now() - HOUR).toISOString() } });
  cal.authDead = true;
  const r = await api('POST', '/crm-calendar/sync', { ...as('A'), body: {} });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.details.code, 'CALENDAR_RECONNECT');
  assert.equal((await accountOf('A')).status, 'reconnect');
  const none = await api('POST', '/crm-calendar/sync', { ...as('A'), body: {} });
  assert.equal(none.body.error.details.code, 'CALENDAR_NOT_CONNECTED', 'only active calendars sync');
  cal.authDead = false;
  assert.match(await connect('A', 'google', cal), /calendar=connected/, 'reconnecting reuses the same account row');
  assert.equal((await app.entityService.findMany(ACC, { filters: { user: ids.userA } })).length, 1);
});

// ─── booking page ───────────────────────────────────────────────────────────

const PAGE = { slug: 'rep-a-cal', enabled: true, title: 'Intro call', durationMinutes: 30, bufferMinutes: 0, minNoticeMinutes: 0, daysAhead: 3, timezone: 'UTC', location: '', addVideoLink: true,
  availability: Object.fromEntries(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((d) => [d, [['00:00', '24:00']]])) };

test('booking page: the rep\'s calendar busy time removes slots; a calendar outage does not block booking', async () => {
  const save = await api('PUT', '/crm-booking-pages/me', { ...as('A'), body: PAGE });
  assert.equal(save.status, 200, JSON.stringify(save.body));
  assert.equal(save.body.data.addVideoLink, true);
  cal.busy = []; cal.calls.length = 0;
  const open = await api('GET', '/booking/rep-a-cal');
  assert.equal(open.status, 200);
  const slots = open.body.data.slots;
  assert.ok(slots.length > 20);
  assert.ok(cal.calls.some((c) => c[0] === 'freeBusy'), 'consulted the calendar');
  const target = slots[10];
  cal.busy = [{ start: target, end: new Date(new Date(target).getTime() + 30 * 60000).toISOString() }];
  const blocked = (await api('GET', '/booking/rep-a-cal')).body.data.slots;
  assert.ok(!blocked.includes(target), 'busy in Google/Outlook = not bookable');
  assert.equal(blocked.length, slots.length - 1);
  cal.failFree = true;
  const outage = await api('GET', '/booking/rep-a-cal');
  assert.equal(outage.status, 200, 'page still works when the calendar is down');
  assert.ok(outage.body.data.slots.includes(target), 'falls back to Grow-only availability');
  cal.failFree = false;
  ids.slots = slots;
  ids.busySlot = target;
});

test('booking: a slot that turns busy between viewing and submitting is refused (409)', async () => {
  const r = await api('POST', '/booking/rep-a-cal', { ip: '10.0.0.1', body: { name: 'Late Larry', email: 'larry@late.test', start: ids.busySlot } });
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'SLOT_TAKEN');
});

test('booking: creates the lead, contact, Grow meeting AND a calendar event that invites the booker, with a video link', async () => {
  cal.calls.length = 0;
  const start = ids.slots[20];
  const r = await api('POST', '/booking/rep-a-cal', { ip: '10.0.0.2', body: { name: 'Bea Booker', email: 'bea@bookers.test', company: 'Bookers Ltd', start } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.data.invited, true);
  assert.equal(r.body.data.joinUrl, 'https://meet.test/abc');
  const create1 = cal.calls.filter((c) => c[0] === 'create');
  assert.equal(create1.length, 1);
  assert.ok(create1[0][1].attendees.includes('bea@bookers.test'));
  assert.equal(create1[0][1].notify, true, 'the booker gets the provider invite');
  assert.equal(create1[0][1].addVideoLink, true);
  const meeting = await app.entityService.findOne(MEETING, r.body.data.meetingId, { populate: { leadCompany: true, organization: true } });
  assert.equal(meeting.organization.id, ids.orgA);
  assert.equal(meeting.location, 'https://meet.test/abc');
  assert.ok(meeting.leadCompany, 'lead created for the booker');
  const link = (await app.entityService.findMany(LINK, { filters: { meeting: meeting.id } }))[0];
  assert.equal(link.origin, 'booking');
  // The next sync neither duplicates nor rewrites it.
  const before = cal.calls.length;
  const s = await sync('A');
  assert.equal(s.pushed, 0);
  assert.equal(cal.calls.slice(before).filter((c) => c[0] !== 'list').length, 0);
  assert.equal((await app.entityService.findMany(MEETING, { filters: { title: { $contains: 'Bea Booker' } } })).length, 1);
  ids.bookedMeeting = meeting.id;
  ids.bookedLead = meeting.leadCompany.id;
  // And the same slot is now taken (Grow side).
  const again = await api('POST', '/booking/rep-a-cal', { ip: '10.0.0.3', body: { name: 'Second', email: 'second@x.test', start } });
  assert.equal(again.status, 409);
});

test('booking still succeeds when the calendar cannot take the event', async () => {
  cal.failCreate = true;
  const r = await api('POST', '/booking/rep-a-cal', { ip: '10.0.0.4', body: { name: 'Cal Down', email: 'caldown@x.test', start: ids.slots[30] } });
  cal.failCreate = false;
  assert.equal(r.status, 201);
  assert.equal(r.body.data.invited, false);
  assert.ok(await app.entityService.findOne(MEETING, r.body.data.meetingId));
});

test('booking validation and the public route stay locked down', async () => {
  const bad = await api('POST', '/booking/rep-a-cal', { ip: '10.0.0.5', body: { name: 'X', email: 'not-an-email', start: ids.slots[5] } });
  assert.equal(bad.status, 400);
  const honey = await api('POST', '/booking/rep-a-cal', { ip: '10.0.0.5', body: { name: 'Bot', email: 'bot@x.test', start: ids.slots[5], website: 'http://spam' } });
  assert.equal(honey.status, 400);
  const weird = await api('GET', '/booking/Not%20A%20Slug!');
  assert.equal(weird.status, 404);
  const cb = await api('GET', '/crm-calendar/status');
  assert.ok([401, 403].includes(cb.status));
});

// ─── timeline ───────────────────────────────────────────────────────────────

test('timeline: lead shows its meetings with the calendar each one is synced to; another org sees nothing', async () => {
  const t = await api('GET', `/crm-calendar/timeline?leadCompanyId=${ids.lead1}`, as('A'));
  assert.equal(t.status, 200);
  const acme = t.body.data.find((x) => x.title.startsWith('Acme discovery'));
  assert.ok(acme, 'calendar-pulled meeting is on the lead');
  assert.equal(acme.calendar.provider, 'google');
  assert.equal(acme.calendar.origin, 'calendar');
  const booked = await api('GET', `/crm-calendar/timeline?leadCompanyId=${ids.bookedLead}`, as('A'));
  assert.equal(booked.body.data[0].calendar.origin, 'booking');
  assert.equal(booked.body.data[0].calendar.joinUrl, 'https://meet.test/abc');
  const stolen = await api('GET', `/crm-calendar/timeline?leadCompanyId=${ids.lead1}`, as('B'));
  assert.deepEqual(stolen.body.data, [], "org B cannot see org A's meetings");
  assert.equal((await api('GET', '/crm-calendar/timeline', as('A'))).status, 400);
});

// ─── disconnect, Internal ───────────────────────────────────────────────────

test('disconnect forgets the tokens and the links but keeps the meetings', async () => {
  const acc = await accountOf('A');
  assert.equal((await api('DELETE', `/crm-calendar/accounts/${acc.id}`, as('B'))).status, 404, "cannot disconnect someone else's calendar");
  assert.equal((await api('DELETE', `/crm-calendar/accounts/${acc.id}`, as('A'))).status, 200);
  assert.equal((await app.entityService.findMany(ACC, { filters: { user: ids.userA } })).length, 0);
  assert.equal((await app.entityService.findMany(LINK, { filters: { organization: ids.orgA } })).length, 0);
  assert.ok(await app.entityService.findOne(MEETING, ids.bookedMeeting), 'meeting survives');
  const open = await api('GET', '/booking/rep-a-cal');
  assert.equal(open.status, 200, 'booking works with no calendar connected');
});

test('Internal mode: every calendar route is a 404 and the cron job is a no-op', async () => {
  process.env.PLATFORM_MODE = 'internal';
  try {
    const r = await api('GET', '/crm-calendar/status', as('A'));
    assert.equal(r.status, 404);
    const cb = await api('GET', '/crm-calendar/oauth/callback/google?code=x&state=y', { raw: true });
    assert.equal(cb.status, 404);
    let ran = false;
    const calls = [];
    const real = svc.syncAll;
    svc.syncAll = async () => { ran = true; return {}; };
    await require('../../config/cron-tasks').calendarSync.task({ strapi: { log: { info: (m) => calls.push(m), error: (m) => calls.push(m) } } });
    svc.syncAll = real;
    assert.equal(ran, false);
  } finally {
    process.env.PLATFORM_MODE = 'saas';
  }
});
