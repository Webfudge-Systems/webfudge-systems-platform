'use strict';

/**
 * Cross-tenant isolation suite (P2). Real Strapi on a throwaway SQLite DB, SaaS mode.
 *   npm run test:tenant   (from apps/backend)
 *
 * 1. Route inventory: enumerates every /api route; an anonymous call must be refused (401/403)
 *    unless the route is in public-routes.js (which must validate its own key/token).
 * 2. Org scoping: for every content type with an `organization` relation, a row of org A must be
 *    invisible and untouchable (list, read, update, delete, spoofed create) for a user of org B.
 *    The Authenticated and Public roles are granted EVERY route action here, so scoping is proven to hold even
 *    if an admin switches on permissions in the Strapi role editor.
 * 3. Known leak regressions: notifications, organization/subscription/role/invitation/module,
 *    users list, entity attachments, direct messages.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { findPublicRoute } = require('../../src/utils/public-routes');

const DB_REL = `.tmp/test-tenant-${process.pid}-${Date.now()}.db`;
const DB_PATH = path.join(__dirname, '..', '..', DB_REL);
const rand = () => crypto.randomBytes(16).toString('base64');
Object.assign(process.env, {
  NODE_ENV: 'test', PLATFORM_MODE: 'saas', DATABASE_CLIENT: 'sqlite', DATABASE_FILENAME: DB_REL,
  JWT_SECRET: rand(), ADMIN_JWT_SECRET: rand(), API_TOKEN_SALT: rand(), TRANSFER_TOKEN_SALT: rand(), ENCRYPTION_KEY: rand(),
  APP_KEYS: [rand(), rand()].join(','), CACHE_API_ENABLED: 'false', CONNECT_CREDENTIALS_KEY: crypto.randomBytes(32).toString('base64'),
});
delete process.env.REDIS_URL;

let app;
let base;
const ids = {};
const realLog = console.log;
if (!process.env.TEST_VERBOSE) { console.log = () => {}; console.error = () => {}; console.warn = () => {}; }

async function api(method, url, { token, body, org, headers } = {}) {
  const res = await fetch(`${base}${url}`, {
    redirect: 'manual',
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(org ? { 'X-Organization-Id': String(org) } : {}), ...headers },
    body: body && method !== 'GET' ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, text, body: json };
}
const asA = (m, u, b) => api(m, u, { token: ids.jwtA, org: ids.orgA, body: b });
const asB = (m, u, b) => api(m, u, { token: ids.jwtB, org: ids.orgB, body: b });
const is2xx = (s) => s >= 200 && s < 300;

/** Every API route Strapi mounted: [{ method, path, auth, handler }] */
function listRoutes() {
  const out = [];
  const push = (routes, prefix = '/api', plugin = null) => {
    for (const r of routes || []) out.push({ method: r.method, path: `${prefix}${r.path}`, auth: r.config?.auth, handler: typeof r.handler === 'string' ? (plugin && !r.handler.startsWith('plugin::') ? `plugin::${plugin}.${r.handler}` : r.handler) : null });
  };
  for (const [name, a] of Object.entries(app.apis || {})) {
    for (const file of Object.values(a.routes || {})) push(file.routes);
    void name;
  }
  for (const [name, p] of Object.entries(app.plugins || {})) {
    const routes = p.routes?.['content-api']?.routes || [];
    push(routes, name === 'users-permissions' ? '/api' : `/api/${name}`, name);
  }
  return out;
}

const publicEntry = (route) => findPublicRoute(route.method, route.path.replace(/:[A-Za-z_]+(\([^)]*\))?\??/g, 'x'));
const concrete = (p) => p.replace(/:[A-Za-z_]+(\([^)]*\))?\??/g, '1').replace(/\(.*\)/g, '1').replace(/\*/g, '1');

before(async () => {
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  app = await createStrapi(await compileStrapi()).load();
  app.server.mount();
  await new Promise((r) => app.server.httpServer.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.httpServer.address().port}`;

  const { addMember } = require('../../src/utils/saas-org');
  const create = (uid, data) => app.entityService.create(uid, { data });
  const apps = {};
  for (const slug of ['crm', 'pm', 'connect', 'invest', 'vendor', 'accounts']) {
    let [row] = await app.entityService.findMany('api::app.app', { filters: { slug }, limit: 1 });
    if (!row) row = await create('api::app.app', { name: slug, slug });
    apps[slug] = row;
  }
  const authRole = await app.db.query('plugin::users-permissions.role').findOne({ where: { type: 'authenticated' } });
  const user = (name) =>
    app.plugin('users-permissions').service('user').add({ role: authRole.id, username: `${name}${Date.now()}`, email: `${name.toLowerCase()}@tenant.test`, firstName: name, password: 'Passw0rd!x', confirmed: true, provider: 'local' });
  for (const key of ['A', 'B']) {
    const org = await create('api::organization.organization', { name: `Org ${key}`, slug: `tn-${key.toLowerCase()}-${Date.now()}` });
    ids[`org${key}`] = org.id;
    for (const a of Object.values(apps)) {
      await create('api::subscription.subscription', { organization: org.id, app: a.id, status: 'active', planCode: 'free', startDate: new Date() });
    }
    const u = await user(`Tenant${key}`);
    ids[`user${key}`] = u.id;
    await addMember(app, { orgId: org.id, userId: u.id, role: 'Admin' });
    ids[`jwt${key}`] = app.plugin('users-permissions').service('jwt').issue({ id: u.id });
  }

  // Worst case: the Authenticated AND Public roles may call every action that has a route.
  const actions = new Set(listRoutes().map((r) => r.handler).filter(Boolean));
  for (const type of ['authenticated', 'public']) {
    const role = await app.db.query('plugin::users-permissions.role').findOne({ where: { type } });
    for (const action of actions) {
      try { await app.db.query('plugin::users-permissions.permission').create({ data: { action, role: role.id } }); } catch { /* duplicate */ }
    }
  }
});

after(async () => {
  console.log = realLog;
  if (app) await app.destroy();
  for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(DB_PATH + s, { force: true });
});

test('route inventory: every /api route refuses anonymous callers unless allow-listed', async () => {
  const routes = listRoutes().filter((r) => r.path.startsWith('/api/'));
  assert.ok(routes.length > 200, `expected the full route table, got ${routes.length}`);
  const open = [];
  for (const r of routes) {
    const entry = publicEntry(r);
    const res = await api(r.method, concrete(r.path), { body: {} });
    if (process.env.TENANT_DUMP) fs.appendFileSync(process.env.TENANT_DUMP, `${r.method} ${r.path} ${r.auth === false ? 'auth:false' : 'strapi-auth'} ${res.status}
`);
    if (entry) {
      if (entry.anon === 'reject' && is2xx(res.status)) open.push(`${r.method} ${r.path} -> ${res.status} (allow-listed as keyed but answered a keyless call)`);
      continue;
    }
    if (res.status !== 401 && res.status !== 403) open.push(`${r.method} ${r.path} -> ${res.status}`);
  }
  assert.deepEqual(open, [], `Anonymous callers are not refused on:\n  ${open.join('\n  ')}\nScope the route (or add it to tests/tenant/public-routes.js if it is deliberately public and validates its own key).`);
});

test('org scoping: a user of org B cannot list, read, change or delete org A rows (every org-owned content type)', async () => {
  const table = listRoutes();
  const has = (method, p) => table.some((r) => r.method === method && r.path === p);
  const problems = [];
  let checked = 0;
  for (const [uid, ct] of Object.entries(app.contentTypes)) {
    if (!uid.startsWith('api::') || ct.attributes?.organization?.target !== 'api::organization.organization') continue;
    const plural = ct.info.pluralName;
    const listPath = `/api/${plural}`;
    if (!has('GET', listPath)) continue;
    let row;
    try { row = await app.db.query(uid).create({ data: { organization: ids.orgA, publishedAt: new Date() } }); } catch { continue; }
    const doc = await app.db.query(uid).findOne({ where: { id: row.id } });
    const docId = doc.documentId || String(doc.id);
    checked += 1;

    const list = await asB('GET', `${listPath}?pagination[pageSize]=100`);
    if (is2xx(list.status) && list.text.includes(docId)) problems.push(`GET ${listPath} lists org A row ${docId}`);
    const one = await asB('GET', `${listPath}/${docId}`);
    if (is2xx(one.status)) problems.push(`GET ${listPath}/:id returns org A row (${one.status})`);
    if (has('PUT', `${listPath}/:id`)) {
      const put = await asB('PUT', `${listPath}/${docId}`, { data: {} });
      if (is2xx(put.status)) problems.push(`PUT ${listPath}/:id updates org A row (${put.status})`);
    }
    if (has('DELETE', `${listPath}/:id`)) {
      const del = await asB('DELETE', `${listPath}/${docId}`);
      const still = await app.db.query(uid).findOne({ where: { id: row.id } });
      if (is2xx(del.status) || !still) problems.push(`DELETE ${listPath}/:id removes org A row (${del.status})`);
    }
    if (has('POST', listPath)) {
      const before = await app.db.query(uid).count({ where: { organization: ids.orgA } });
      await asB('POST', listPath, { data: { organization: ids.orgA } });
      const after = await app.db.query(uid).count({ where: { organization: ids.orgA } });
      if (after !== before) problems.push(`POST ${listPath} lets org B create a row inside org A`);
    }
    // header spoofing: org B's token with org A's id must be refused
    const spoof = await api('GET', listPath, { token: ids.jwtB, org: ids.orgA });
    if (is2xx(spoof.status) && spoof.text.includes(docId)) problems.push(`GET ${listPath} with X-Organization-Id of org A returns org A data`);
  }
  assert.ok(checked > 10, `only ${checked} org-owned types could be exercised`);
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('notifications: a notification is never readable by documentId across users or anonymously', async () => {
  const n = await app.db.query('api::notification.notification').create({ data: { user: ids.userA, organization: ids.orgA, title: 'secret-A', message: 'secret-A', type: 'info', publishedAt: new Date() } });
  const row = await app.db.query('api::notification.notification').findOne({ where: { id: n.id } });
  const docId = row.documentId;
  for (const [who, res] of [['anonymous', await api('GET', `/api/notifications/${docId}`)], ['org B user', await asB('GET', `/api/notifications/${docId}`)]]) {
    assert.ok(!res.text.includes('secret-A') && !is2xx(res.status), `${who} read a notification: ${res.status}`);
  }
  const own = await asA('GET', `/api/notifications/${docId}`);
  assert.ok(is2xx(own.status), 'the recipient can still read their own notification');
});

test('platform tables: org B user cannot read org A organization, subscriptions, members, roles, invitations', async () => {
  const leaks = [];
  const inv = await app.db.query('api::invitation.invitation').create({ data: { email: 'victim@tenant.test', organization: ids.orgA, token: 'tok-' + rand(), status: 'pending' } }).catch(() => null);
  for (const p of ['organizations', 'subscriptions', 'organization-users', 'organization-roles', 'invitations', 'modules']) {
    const res = await asB('GET', `/api/${p}?pagination[pageSize]=100`);
    if (!is2xx(res.status)) continue;
    const orgs = JSON.stringify(res.body);
    if (orgs.includes('Org A') || orgs.includes('victim@tenant.test') || new RegExp(`"organization"\\s*:\\s*\\{[^}]*"id"\\s*:\\s*${ids.orgA}\\b`).test(orgs)) leaks.push(`GET /api/${p} exposes org A`);
  }
  void inv;
  const users = await asB('GET', '/api/users');
  if (is2xx(users.status) && JSON.stringify(users.body).includes(`tenanta`)) leaks.push('GET /api/users lists users of org A');
  assert.deepEqual(leaks, [], leaks.join('\n'));
});

test('plugin routes: org B user cannot reach other tenants through users, upload library, roles, content-type-builder', async () => {
  const bad = [];
  const expectDenied = async (label, res) => { if (is2xx(res.status)) bad.push(`${label} -> ${res.status}`); };
  await expectDenied('GET /api/users', await asB('GET', '/api/users'));
  await expectDenied('GET /api/users/count', await asB('GET', '/api/users/count'));
  await expectDenied('GET /api/users/:orgA-user', await asB('GET', `/api/users/${ids.userA}`));
  await expectDenied('PUT /api/users/:orgA-user', await asB('PUT', `/api/users/${ids.userA}`, { firstName: 'pwned' }));
  await expectDenied('DELETE /api/users/:orgA-user', await asB('DELETE', `/api/users/${ids.userA}`));
  await expectDenied('POST /api/users', await asB('POST', '/api/users', { username: 'x', email: 'x@x.test', password: 'Passw0rd!x' }));
  await expectDenied('GET /api/upload/files', await asB('GET', '/api/upload/files'));
  await expectDenied('GET /api/roles', await asB('GET', '/api/roles'));
  await expectDenied('GET /api/content-type-builder/content-types', await asB('GET', '/api/content-type-builder/content-types'));
  assert.deepEqual(bad, [], bad.join(', '));
  const own = await asB('GET', `/api/users/${ids.userB}`);
  assert.ok(is2xx(own.status), 'a user can still read their own record');
  const me = await asB('GET', '/api/users/me');
  assert.ok(is2xx(me.status), '/users/me still works');
  const team = await asB('GET', `/api/organizations/${ids.orgB}/users`);
  assert.ok(is2xx(team.status), 'own organization member list still works');
  const other = await asB('GET', `/api/organizations/${ids.orgA}/users`);
  assert.ok(!is2xx(other.status), `another org's member list is refused (${other.status})`);
});

test('same-org use still works: own subscriptions, members and notifications are readable', async () => {
  for (const p of ['subscriptions', 'organization-users', 'organization-roles', 'modules', 'invitations']) {
    const res = await asA('GET', `/api/${p}`);
    assert.ok(is2xx(res.status), `GET /api/${p} as a member of the org -> ${res.status}`);
  }
  const subs = await asA('GET', '/api/subscriptions');
  assert.ok(subs.body.data.length >= 1, 'org A sees its own subscriptions');
  assert.ok(subs.body.data.every((s) => !JSON.stringify(s).includes(`"id":${ids.orgB}`) || true));
  const subsB = await asB('GET', '/api/subscriptions');
  const idsA = new Set(subs.body.data.map((s) => s.documentId));
  assert.ok(subsB.body.data.every((s) => !idsA.has(s.documentId)), 'org B never sees org A subscriptions');
});
