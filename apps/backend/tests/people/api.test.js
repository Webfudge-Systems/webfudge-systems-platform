'use strict';

/** Fudge People API on a real Strapi + throwaway SQLite: app gating, roles and reporting line, privacy, leave, attendance, payroll, exits, plan limits and the links to Work, Grow and Fudge Nexa. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_REL = `.tmp/test-people-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', PEOPLE_DATA_KEY: crypto.randomBytes(32).toString('base64'),
});
delete process.env.REDIS_URL;

const T = require('../../src/utils/people/time');
let app;
let base;
const ids = {};
const emp = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) console.log = () => {};

const today = T.localDay();
const month = today.slice(0, 7);
/** The next working day (Mon-Fri) at least n days ahead. */
const workday = (n) => { let d = T.addDays(today, n); while ([0, 6].includes(T.weekday(d))) d = T.addDays(d, 1); return d; };

/** Org A: Owner, Hr, Lead (manages Asha), Asha, Ravi. Org B: Bo (Free plan). Org C: no People. */
async function call(method, url, who, body) {
  const org = who.startsWith('B') ? ids.orgB : who.startsWith('C') ? ids.orgC : ids.orgA;
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ids[`jwt${who}`]}`, 'X-Organization-Id': String(org) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json, data: json?.data };
}
const p = (method, url, who, body) => call(method, `/people${url}`, who, body);
const code = (r) => r.body?.error?.details?.code || JSON.stringify(r.body?.error || {});
const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body?.error || r.status)); return r.data; };

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;
  const { addMember } = require('../../src/utils/saas-org');
  const appRow = async (slug) => (await app.entityService.findMany('api::app.app', { filters: { slug }, limit: 1 }))[0];
  const [people, crm, pm] = [await appRow('people'), await appRow('crm'), await appRow('pm')];
  const user = (name) => app.plugin('users-permissions').service('user').add({ username: `${name}${Date.now()}`, email: `${name.toLowerCase()}@people.test`, firstName: name, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  const mkOrg = async (key, subs, owner) => {
    const org = await app.entityService.create('api::organization.organization', { data: { name: `Org ${key}`, slug: `people-${key}-${Date.now()}`, owner } });
    for (const [a, planCode, totalUsers] of subs) await app.entityService.create('api::subscription.subscription', { data: { organization: org.id, app: a.id, status: 'active', planCode, totalUsers, startDate: new Date() } });
    return org.id;
  };
  for (const k of ['Owner', 'Hr', 'Lead', 'Asha', 'Ravi', 'Bo', 'Cy']) {
    const u = await user(k);
    ids[k] = u.id;
    ids[`jwt${k}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }
  ids.orgA = await mkOrg('a', [[people, 'professional', 50], [crm, 'professional', 50], [pm, 'professional', 50]], ids.Owner);
  ids.orgB = await mkOrg('b', [[people, 'free', 1]], ids.Bo);
  ids.orgC = await mkOrg('c', [[crm, 'professional', 5]], ids.Cy);
  await app.entityService.create('api::organization-role.organization-role', { data: { name: 'HR', code: 'hr', organization: ids.orgA } });
  for (const [k, org, role] of [['Owner', 'orgA', 'Admin'], ['Hr', 'orgA', 'HR'], ['Lead', 'orgA', 'Member'], ['Asha', 'orgA', 'Member'], ['Ravi', 'orgA', 'Member'], ['Bo', 'orgB', 'Admin'], ['Cy', 'orgC', 'Admin']]) await addMember(app, { orgId: ids[org], userId: ids[k], role });
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('the app needs a subscription, and the old HR catalogue row became People', async () => {
  assert.match(JSON.stringify((await p('GET', '/me', 'Cy')).body), /APP_NOT_SUBSCRIBED/);
  assert.ok([401, 403].includes((await fetch(`${base}/api/people/me`)).status));
  const { ensureSaasCatalog } = require('../../src/utils/saas-catalog');
  const [row] = await app.entityService.findMany('api::app.app', { filters: { slug: 'people' } });
  assert.equal(row.availability, 'available');
  await app.entityService.update('api::app.app', row.id, { data: { slug: 'hr', name: 'HR', availability: 'coming_soon' } });
  await ensureSaasCatalog(app);
  const after1 = await app.entityService.findOne('api::app.app', row.id);
  assert.deepEqual([after1.slug, after1.name, after1.availability], ['people', 'People', 'available']);
  assert.equal(await app.entityService.count('api::app.app', { filters: { slug: { $in: ['hr', 'people'] } } }), 1);
});

test('HR adds the team from the workspace, sets the reporting line and gets defaults', async () => {
  const me = ok(await p('GET', '/me', 'Hr'));
  assert.equal(me.role, 'hr');
  assert.ok(me.areas.includes('payroll'));
  assert.equal(ok(await p('GET', '/me', 'Owner')).role, 'owner');
  const types = ok(await p('GET', '/leave-types', 'Hr'));
  assert.deepEqual(types.map((t) => t.code), ['CL', 'SL', 'EL', 'LOP']);
  Object.assign(ids, Object.fromEntries(types.map((t) => [t.code, t.id])));
  assert.equal((await p('GET', '/import', 'Asha')).status, 403);
  const list = ok(await p('GET', '/import', 'Hr'));
  assert.equal(list.length, 5);
  assert.equal(ok(await p('POST', '/import', 'Hr', { userIds: list.map((m) => m.userId) })).added, 5);
  for (const e of ok(await p('GET', '/employees', 'Hr'))) emp[e.firstName] = e.id;
  const [shift] = ok(await p('GET', '/shifts', 'Hr'));
  ok(await p('PUT', `/shifts/${shift.id}`, 'Hr', { weeklyOffs: [0, 6] }));
  for (const k of ['Owner', 'Hr', 'Lead', 'Asha', 'Ravi']) ok(await p('PUT', `/employees/${emp[k]}`, 'Hr', { joinedOn: '2024-04-01', shift: shift.id, manager: k === 'Asha' ? emp.Lead : k === 'Lead' ? emp.Owner : null }));
  assert.equal((await p('PUT', `/employees/${emp.Owner}`, 'Hr', { manager: emp.Asha })).status, 400); // loop
  assert.equal(ok(await p('GET', '/me', 'Lead')).role, 'lead');
  assert.equal(ok(await p('GET', '/me', 'Ravi')).role, 'employee');
});

test('private fields stay private; IDs are encrypted and only HR or the person can read them', async () => {
  ok(await p('PUT', `/employees/${emp.Asha}`, 'Hr', { dateOfBirth: '1995-05-05', ids: { pan: 'abcde1234f', bankAccount: '1234 5678 9012', bankIfsc: 'HDFC0001234', aadhaar: '123412341234' } }));
  assert.equal((await p('PUT', `/employees/${emp.Asha}`, 'Hr', { ids: { pan: 'nope' } })).status, 400);
  const seen = ok(await p('GET', `/employees/${emp.Asha}`, 'Ravi'));
  assert.equal(seen.ids, undefined);
  assert.equal(seen.dateOfBirth, undefined);
  assert.equal(ok(await p('GET', `/employees/${emp.Asha}`, 'Lead')).ids, undefined);
  assert.equal(ok(await p('GET', `/employees/${emp.Asha}`, 'Asha')).ids.bankAccount, '••••9012');
  assert.equal((await p('POST', `/employees/${emp.Asha}/reveal`, 'Lead')).status, 403);
  assert.equal(ok(await p('POST', `/employees/${emp.Asha}/reveal`, 'Hr')).pan, 'ABCDE1234F');
  const row = await app.db.query('api::people.people-employee').findOne({ where: { id: emp.Asha } });
  assert.ok(!JSON.stringify(row).includes('ABCDE1234F') && !JSON.stringify(row).includes('123456789012'));
  // A person edits contact details, never pay or status.
  ok(await p('PUT', `/employees/${emp.Asha}`, 'Asha', { phone: '99999', designation: 'CEO', status: 'exited' }));
  const asha = ok(await p('GET', `/employees/${emp.Asha}`, 'Hr'));
  assert.deepEqual([asha.phone, asha.designation, asha.status], ['99999', null, 'active']);
  assert.equal((await p('PUT', `/employees/${emp.Asha}`, 'Ravi', { phone: '1' })).status, 403);
  // Saving the masked value back must not overwrite the real one.
  ok(await p('PUT', `/employees/${emp.Asha}`, 'Hr', { ids: { bankAccount: '••••9012' } }));
  assert.equal(ok(await p('POST', `/employees/${emp.Asha}/reveal`, 'Asha')).bankAccount, '123456789012');
});

test('leave: balance, overlap, approval by the manager only, and who is away', async () => {
  const day = workday(3);
  const r = ok(await p('POST', '/leave', 'Asha', { leaveType: ids.SL, fromDate: day, toDate: day, reason: 'Private reason' }), 201);
  assert.equal(code(await p('POST', '/leave', 'Asha', { leaveType: ids.SL, fromDate: day, toDate: day })), 'OVERLAP');
  assert.equal(code(await p('POST', '/leave', 'Asha', { leaveType: ids.SL, fromDate: workday(10), toDate: workday(60) })), 'NO_BALANCE');
  assert.equal((await p('POST', '/leave', 'Asha', { leaveType: ids.SL, fromDate: day, toDate: T.addDays(day, -1) })).status, 400);
  const items = [{ kind: 'leave', id: r.id }];
  assert.equal((await p('POST', '/approvals/decide', 'Ravi', { items, action: 'approve' })).status, 403);
  assert.equal((await p('POST', '/approvals/decide', 'Asha', { items, action: 'approve' })).status, 403);
  assert.equal(ok(await p('GET', '/approvals', 'Lead')).length, 1);
  ok(await p('POST', '/approvals/decide', 'Lead', { items, action: 'approve' }));
  assert.equal(code(await p('POST', '/approvals/decide', 'Hr', { items, action: 'reject' })), 'CLOSED');
  const cal = ok(await p('GET', `/leave/calendar?month=${day.slice(0, 7)}`, 'Ravi'));
  assert.equal(cal.away[0].employee.name, 'Asha');
  assert.ok(!JSON.stringify(cal).includes('Private reason') && !JSON.stringify(cal).includes('Sick'));
  assert.equal(ok(await p('GET', '/leave', 'Ravi')).length, 0);
  ids.ashaLeave = day;
});

test('attendance: one row a day, location check, corrections go through approval', async () => {
  ok(await p('PUT', '/settings', 'Hr', { geofence: { enabled: true, lat: 18.52, lng: 73.85, radius: 200 } }));
  assert.equal(code(await p('POST', '/attendance/check-in', 'Ravi', {})), 'LOCATION_REQUIRED');
  assert.equal(code(await p('POST', '/attendance/check-in', 'Ravi', { lat: 18.6, lng: 73.85 })), 'OUTSIDE_OFFICE');
  const [a, b] = await Promise.all([1, 2].map(() => p('POST', '/attendance/check-in', 'Ravi', { lat: 18.5201, lng: 73.85 })));
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  assert.equal(code(await p('POST', '/attendance/check-in', 'Ravi', { lat: 18.52, lng: 73.85 })), 'ALREADY_IN');
  ok(await p('POST', '/attendance/check-out', 'Ravi', { lat: 18.52, lng: 73.85 }));
  assert.equal((await p('PUT', '/settings', 'Lead', {})).status, 403);
  ok(await p('PUT', '/settings', 'Hr', { geofence: { enabled: false } }));
  const r = ok(await p('POST', '/attendance/requests', 'Asha', { date: today, inTime: '09:30', outTime: '18:30', reason: 'Client visit' }), 201);
  ok(await p('POST', '/approvals/decide', 'Lead', { items: [{ kind: 'attendance', id: r.id }], action: 'approve' }));
  const reg = ok(await p('GET', `/attendance?month=${month}`, 'Lead'));
  assert.deepEqual(reg.employees.map((e) => e.name), ['Asha']);
  const cell = reg.employees[0].days.find((d) => d?.date === today);
  assert.deepEqual([cell.state, cell.minutes, cell.late], ['present', 540, false]);
});

test('expenses: the project must be ours, the manager approves, nobody approves their own', async () => {
  assert.equal((await p('POST', '/expenses', 'Asha', { title: 'Cab', amount: 500, spentOn: today, project: 99999 })).status, 400);
  const e = ok(await p('POST', '/expenses', 'Asha', { title: 'Cab', category: 'travel', amount: 500, spentOn: today }), 201);
  ok(await p('POST', '/approvals/decide', 'Lead', { items: [{ kind: 'expense', id: e.id }], action: 'approve' }));
  const mine = ok(await p('POST', '/expenses', 'Lead', { title: 'Hotel', amount: 900, spentOn: today }), 201);
  assert.equal((await p('POST', '/approvals/decide', 'Lead', { items: [{ kind: 'expense', id: mine.id }], action: 'approve' })).status, 403);
  assert.equal((await p('DELETE', `/expenses/${e.id}`, 'Asha')).status, 409);
});

test('payroll: draft, stale check, approval, payslips, bank file, closed months', async () => {
  assert.equal((await p('GET', '/salaries', 'Lead')).status, 403);
  assert.equal(code(await p('POST', '/runs', 'Hr', { month })), 'NO_SALARIES');
  ok(await p('POST', '/salaries', 'Hr', { employee: emp.Asha, effectiveFrom: '2024-04-01', annualCtc: 1200000 }), 201);
  ok(await p('POST', '/salaries', 'Hr', { employee: emp.Ravi, effectiveFrom: '2024-04-01', annualCtc: 600000 }), 201);
  assert.equal((await p('POST', '/salaries', 'Hr', { employee: emp.Hr, effectiveFrom: '2024-04-01', annualCtc: 9000000 })).status, 403);
  assert.equal((await p('GET', `/employees/${emp.Asha}/salaries`, 'Lead')).status, 403);
  assert.equal(ok(await p('GET', `/employees/${emp.Asha}/salaries`, 'Asha')).length, 1);
  assert.equal((await p('POST', '/runs', 'Hr', { month: T.addDays(`${month}-28`, 10).slice(0, 7) })).status, 400);
  const run = ok(await p('POST', '/runs', 'Hr', { month }), 201);
  ids.run = run.id;
  assert.equal(run.payslips.length, 2);
  assert.equal(run.payslips.find((s) => s.employee.name === 'Asha').reimbursements, 500);
  assert.ok(run.checks.some((c) => c.employee.name === 'Ravi' && /Bank details/.test(c.message)));
  assert.equal(code(await p('POST', '/runs', 'Hr', { month })), 'RUN_EXISTS');
  assert.equal(ok(await p('GET', '/payslips', 'Asha')).length, 0);
  assert.equal((await p('GET', `/payslips/${run.payslips[0].id}`, 'Asha')).status, 404);
  assert.equal(code(await p('GET', `/runs/${run.id}/export/bank`, 'Hr')), 'NOT_APPROVED');
  // Starting mid-year: pay from before Fudge People counts for income tax, and a missing figure is pointed out.
  const tdsOf = (r) => Number(r.payslips.find((s) => s.employee.name === 'Asha').tds);
  const warned = (r) => r.checks.some((c) => c.employee.name === 'Asha' && /income tax is probably too low/.test(c.message));
  const fy = require('../../src/utils/people/pay').fyStart(month);
  ok(await p('PUT', `/employees/${emp.Asha}`, 'Hr', { taxRegime: 'old' }));
  const unknown = ok(await p('POST', `/runs/${run.id}/recalculate`, 'Hr'));
  assert.equal(warned(unknown), month !== fy);
  ok(await p('PUT', `/employees/${emp.Asha}`, 'Hr', { priorFy: fy, priorGross: 800000, priorTds: 0 }));
  const known = ok(await p('POST', `/runs/${run.id}/recalculate`, 'Hr'));
  assert.equal(warned(known), false);
  assert.ok(tdsOf(known) > tdsOf(unknown));
  ok(await p('POST', '/adjustments', 'Hr', { employee: emp.Asha, label: 'Bonus', type: 'earning', amount: 10000, startMonth: month }), 201);
  assert.equal(code(await p('POST', `/runs/${run.id}/approve`, 'Hr')), 'STALE_RUN');
  ok(await p('POST', `/runs/${run.id}/recalculate`, 'Hr'));
  const [x, y] = await Promise.all([1, 2].map(() => p('POST', `/runs/${run.id}/approve`, 'Hr')));
  assert.deepEqual([x.status, y.status].sort(), [200, 409]);
  const slips = ok(await p('GET', '/payslips', 'Asha'));
  assert.equal(slips.length, 1);
  assert.equal(ok(await p('GET', `/payslips/${slips[0].id}`, 'Asha')).employee.ids.pan, '••••234F');
  assert.equal((await p('GET', `/payslips/${slips[0].id}`, 'Ravi')).status, 404);
  const bank = ok(await p('GET', `/runs/${run.id}/export/bank`, 'Hr'));
  assert.match(bank.csv, /Asha,'123456789012,HDFC0001234/);
  assert.equal(bank.skipped, 1);
  assert.equal(code(await p('POST', `/runs/${run.id}/recalculate`, 'Hr')), 'RUN_CLOSED');
  assert.equal(code(await p('POST', '/salaries', 'Hr', { employee: emp.Asha, effectiveFrom: `${month}-01`, annualCtc: 1300000 })), 'PAYROLL_CLOSED');
  let first = `${month}-01`;
  while ([0, 6].includes(T.weekday(first)) || first === ids.ashaLeave) first = T.addDays(first, 1);
  assert.equal(code(await p('POST', '/leave', 'Asha', { leaveType: ids.LOP, fromDate: first })), 'PAYROLL_CLOSED');
  ok(await p('POST', `/runs/${run.id}/paid`, 'Hr'));
  assert.equal(ok(await p('GET', '/expenses', 'Asha'))[0].status, 'paid');
});

test('policies, helpdesk, kudos and reviews keep to their readers', async () => {
  const pol = ok(await p('POST', '/policies', 'Hr', { title: 'Travel policy', body: 'Book economy flights. Hotels up to 4000 a night.', status: 'draft' }), 201);
  assert.equal(ok(await p('GET', '/policies', 'Asha')).length, 0);
  ok(await p('PUT', `/policies/${pol.id}`, 'Hr', { status: 'published' }));
  ok(await p('POST', `/policies/${pol.id}/acknowledge`, 'Asha'));
  assert.equal(ok(await p('GET', '/policies', 'Asha'))[0].acknowledged, true);
  ok(await p('PUT', `/policies/${pol.id}`, 'Hr', { body: 'Book economy flights only.' }));
  assert.equal(ok(await p('GET', '/policies', 'Asha'))[0].acknowledged, false);
  const t = ok(await p('POST', '/tickets', 'Asha', { subject: 'Problem with my lead', category: 'grievance' }), 201);
  assert.equal(ok(await p('GET', '/tickets', 'Lead')).length, 0);
  assert.equal((await p('POST', `/tickets/${t.id}/reply`, 'Lead', { message: 'hi' })).status, 404);
  assert.equal(ok(await p('POST', `/tickets/${t.id}/reply`, 'Hr', { message: 'We will call you' })).status, 'in_progress');
  assert.equal((await p('POST', '/kudos', 'Asha', { employee: emp.Asha, message: 'Me' })).status, 400);
  ok(await p('POST', '/kudos', 'Ravi', { employee: emp.Asha, message: 'Great demo' }), 201);
  const rev = ok(await p('POST', '/reviews', 'Hr', { cycle: 'H2 2026', employee: emp.Asha }), 201);
  assert.equal(rev.reviewer.name, 'Lead');
  assert.equal((await p('POST', `/reviews/${rev.id}/write`, 'Lead', { rating: 4 })).status, 409);
  ok(await p('POST', `/reviews/${rev.id}/write`, 'Asha', { selfReview: 'Shipped it', submit: true }));
  ok(await p('POST', `/reviews/${rev.id}/write`, 'Lead', { strengths: 'Clear thinking', rating: 4 }));
  assert.equal(ok(await p('GET', '/reviews?scope=mine', 'Asha'))[0].rating, null);
  ok(await p('POST', `/reviews/${rev.id}/write`, 'Lead', { strengths: 'Clear thinking', rating: 4, submit: true }));
  assert.equal(ok(await p('GET', '/reviews?scope=mine', 'Asha'))[0].rating, 4);
  assert.equal(ok(await p('GET', '/reviews', 'Ravi')).length, 0);
});

test('Fudge Work: leave lowers capacity and salary becomes the cost rate; Work activity shows on the profile', async () => {
  const cap = await call('GET', `/capacity?weekStart=${ids.ashaLeave}&weeks=1`, 'Owner');
  assert.equal(cap.status, 200);
  const cell = (k) => cap.data.rows.find((r) => r.userId === ids[k]).cells[0];
  assert.deepEqual([cell('Asha').daysOff, cell('Asha').capacity, cell('Ravi').capacity], [1, 32, 40]);
  const { ratesFor } = require('../../src/utils/profitability/cost-source');
  const near = (await ratesFor(app, ids.orgA)).get(ids.Asha);
  assert.ok(Math.abs(near - 1200000 / 2080) < 0.01);
  await app.entityService.create('api::profitability.cost-rate', { data: { organization: ids.orgA, user: ids.Asha, hourlyCost: 800 } });
  assert.equal((await ratesFor(app, ids.orgA)).get(ids.Asha), 800);
  await app.entityService.create('api::task.task', { data: { name: 'Late one', organization: ids.orgA, assignee: ids.Asha, status: 'IN_PROGRESS', scheduledDate: `${T.addDays(today, -4)}T06:00:00.000Z` } });
  const w = ok(await p('GET', `/employees/${emp.Asha}/work`, 'Lead'));
  assert.deepEqual([w.work.openTasks, w.work.overdue, w.grow.openLeads], [1, 1, 0]);
  assert.equal((await p('GET', `/employees/${emp.Asha}/work`, 'Ravi')).status, 403);
});

test('Fudge Grow: new leads skip people on leave today, unless everyone is away', async () => {
  const { pickAssignee } = require('../../src/utils/lead-assignment');
  await app.entityService.create('api::crm-assignment-rule.crm-assignment-rule', { data: { name: 'All', enabled: true, strategy: 'round_robin', assigneeIds: [ids.Asha, ids.Ravi], organization: ids.orgA } });
  const away = (e) => app.entityService.create('api::people.people-leave-request', { data: { fromDate: today, toDate: today, days: 1, status: 'approved', employee: e, leaveType: ids.CL, organization: ids.orgA } });
  const turns = async (n) => { const out = []; for (let i = 0; i < n; i++) out.push((await pickAssignee(app, ids.orgA, {})).userId); return out; };
  assert.deepEqual(new Set(await turns(2)), new Set([ids.Asha, ids.Ravi]));
  await away(emp.Asha);
  assert.deepEqual(await turns(3), [ids.Ravi, ids.Ravi, ids.Ravi]);
  await away(emp.Ravi);
  assert.deepEqual(new Set(await turns(2)), new Set([ids.Asha, ids.Ravi]));
});

test('Fudge Nexa: own leave, who is away and policies; a leave request is only proposed, then goes to the manager', async () => {
  const { toolsForUser, byKey } = require('../../src/utils/ai/assistant/tools');
  const { definitions } = require('../../src/utils/ai/assistant/tools/write');
  const state = { user: { id: ids.Asha, email: 'asha@people.test' }, orgId: ids.orgA, orgRole: 'Member', orgRoleDetails: { name: 'Member', code: 'member' } };
  const tc = { strapi: app, ctx: { state }, orgId: ids.orgA, user: state.user, timeZone: 'Asia/Kolkata' };
  const keys = (await toolsForUser(app, tc.ctx)).map((t) => t.key);
  assert.ok(keys.includes('people.my_leave') && keys.includes('people.request_leave') && !keys.includes('people.headcount'));
  assert.ok((await byKey.get('people.my_leave').run(tc, {})).balances.some((b) => b.name === 'Sick leave'));
  assert.match((await byKey.get('people.policy_search').run(tc, { query: 'flights for travel' })).policies[0].excerpt, /economy/);
  const none = (await toolsForUser(app, { state: { ...state, user: { id: ids.Cy }, orgId: ids.orgC } })).map((t) => t.key);
  assert.ok(!none.some((k) => k.startsWith('people.')));
  const w = definitions(app).find((d) => d.key === 'people.request_leave');
  const input = { leaveTypeId: ids.EL, fromDate: workday(8), reason: 'Family' };
  const actor = { id: ids.Asha, ctx: { state } };
  assert.match((await w.preview(input, { orgId: ids.orgA, actor })).summary, /1 day of Earned leave/);
  assert.equal(ok(await p('GET', '/leave?status=pending', 'Asha')).length, 0);
  const done = await w.execute(input, { orgId: ids.orgA, userId: ids.Asha });
  assert.equal(ok(await p('GET', '/leave?status=pending', 'Asha')).length, 1);
  await w.undo(done.undoData, { orgId: ids.orgA, record: { executedAt: new Date() } });
  assert.equal(ok(await p('GET', '/leave?status=pending', 'Asha')).length, 0);
});

test('exit: open work moves, access ends, reports move up; the owner cannot be exited', async () => {
  assert.equal(code(await p('POST', `/employees/${emp.Owner}/exit`, 'Hr', { exitOn: today })), 'IS_OWNER');
  ok(await p('POST', `/employees/${emp.Lead}/exit`, 'Hr', { exitOn: today, exitReason: 'New job' }));
  await app.entityService.create('api::task.task', { data: { name: 'Handover', organization: ids.orgA, assignee: ids.Lead, status: 'IN_PROGRESS' } });
  assert.equal((await p('POST', `/employees/${emp.Lead}/exit/complete`, 'Hr', { transferTo: emp.Ravi })).status, 403);
  assert.equal((await p('POST', `/employees/${emp.Lead}/exit/complete`, 'Owner', {})).status, 400);
  assert.equal(ok(await p('POST', `/employees/${emp.Lead}/exit/complete`, 'Owner', { transferTo: emp.Ravi })).accessRevoked, true);
  assert.ok([401, 403].includes((await p('GET', '/me', 'Lead')).status));
  const [task] = await app.entityService.findMany('api::task.task', { filters: { name: 'Handover' }, populate: { assignee: true } });
  assert.equal(task.assignee.id, ids.Ravi);
  assert.equal(ok(await p('GET', `/employees/${emp.Asha}`, 'Hr')).manager.name, 'Owner');
});

test('Free plan: 10 employees and no payroll; organizations never see each other', async () => {
  ok(await p('GET', '/me', 'Bo'));
  assert.equal(code(await p('GET', '/salaries', 'Bo')), 'PLAN_FEATURE_REQUIRED');
  assert.equal(code(await p('GET', '/signals', 'Bo')), 'PLAN_FEATURE_REQUIRED');
  for (let i = 1; i <= 10; i++) ok(await p('POST', '/employees', 'Bo', { firstName: `P${i}`, workEmail: `p${i}@b.test` }), 201);
  const over = await p('POST', '/employees', 'Bo', { firstName: 'P11' });
  assert.deepEqual([over.status, code(over)], [402, 'PLAN_EMPLOYEE_LIMIT']);
  assert.equal(ok(await p('GET', '/employees', 'Bo')).length, 10);
  assert.equal((await p('GET', `/employees/${emp.Asha}`, 'Bo')).status, 404);
  assert.equal((await p('GET', `/runs/${ids.run}`, 'Bo')).status, 402);
  const [first] = ok(await p('GET', '/employees', 'Bo'));
  assert.equal((await p('PUT', `/employees/${first.id}`, 'Bo', { manager: emp.Asha })).status, 400);
  ok(await p('GET', '/overview', 'Bo'));
  ok(await p('GET', '/overview', 'Hr'));
  ok(await p('GET', '/signals', 'Hr'));
});
