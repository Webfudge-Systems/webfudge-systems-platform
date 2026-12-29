'use strict';

/** Auth rate limiter, JWT secret rule and upload allowlist. No Strapi boot needed.  npm run test:security */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

process.env.AUTH_RATE_LIMIT_FORCE = 'true';
const limiter = require('../../src/middlewares/auth-rate-limit')();
const { resetRateLimits } = require('../../src/utils/lead-capture/rate-limit');

function call(body, { path: p = '/api/auth/login', ip = '1.1.1.1', method = 'POST' } = {}) {
  const ctx = {
    method, path: p,
    request: { body, ip, headers: { 'x-forwarded-for': `9.9.9.9, ${ip}` } },
    status: 200, body: null, headers: {},
    set(k, v) { this.headers[k] = v; },
  };
  let reached = false;
  return limiter(ctx, async () => { reached = true; }).then(() => ({ ctx, reached }));
}

test('login: 8 attempts on one account, the 9th is refused with 429 + Retry-After', async () => {
  resetRateLimits();
  for (let i = 0; i < 8; i++) assert.equal((await call({ identifier: 'a@x.com', password: 'p' }, { ip: `2.2.2.${i}` })).reached, true);
  const r = await call({ identifier: 'A@x.com', password: 'p' }, { ip: '2.2.2.99' });
  assert.equal(r.reached, false);
  assert.equal(r.ctx.status, 429);
  assert.ok(Number(r.ctx.headers['Retry-After']) > 0);
});

test('login: one IP spraying many accounts is cut off at 20', async () => {
  resetRateLimits();
  for (let i = 0; i < 20; i++) assert.equal((await call({ identifier: `u${i}@x.com` }, { ip: '3.3.3.3' })).reached, true);
  assert.equal((await call({ identifier: 'u21@x.com' }, { ip: '3.3.3.3' })).ctx.status, 429);
});

test('a spoofed leading X-Forwarded-For entry does not dodge the per-IP limit', async () => {
  resetRateLimits();
  for (let i = 0; i < 20; i++) await call({ identifier: `s${i}@x.com` }, { ip: '4.4.4.4' });
  const ctx = { method: 'POST', path: '/api/auth/login', request: { body: { identifier: 'new@x.com' }, ip: '4.4.4.4', headers: { 'x-forwarded-for': '7.7.7.7, 4.4.4.4' } }, status: 200, set() {} };
  await limiter(ctx, async () => {});
  assert.equal(ctx.status, 429);
});

test('other routes and methods are untouched', async () => {
  resetRateLimits();
  for (let i = 0; i < 50; i++) assert.equal((await call({}, { path: '/api/projects', ip: '5.5.5.5' })).reached, true);
  for (let i = 0; i < 50; i++) assert.equal((await call({}, { method: 'GET', ip: '5.5.5.5' })).reached, true);
});

test('production refuses to start without JWT_SECRET (the fallback is public)', () => {
  const platform = path.join(__dirname, '../../src/utils/platform.js');
  const saved = { ...process.env };
  try {
    delete process.env.JWT_SECRET; delete process.env.PLATFORM_MODE;
    process.env.NODE_ENV = 'production';
    delete require.cache[platform];
    assert.throws(() => require(platform).jwtSecret(), /JWT_SECRET must be set in production/);
    process.env.NODE_ENV = 'development';
    assert.ok(require(platform).jwtSecret());
    process.env.NODE_ENV = 'production'; process.env.JWT_SECRET = 'x'.repeat(40);
    assert.equal(require(platform).jwtSecret(), 'x'.repeat(40));
  } finally {
    Object.keys(process.env).forEach((k) => { if (!(k in saved)) delete process.env[k]; });
    Object.assign(process.env, saved);
  }
});

test('upload config: scripts and SVG are refused, normal documents and images pass', () => {
  const src = require('node:fs').readFileSync(path.join(__dirname, '../../config/plugins.js'), 'utf8');
  const cfg = require('../../config/plugins.js')({ env: Object.assign((k, d) => process.env[k] ?? d, {}) });
  const sec = cfg.upload.config.security;
  assert.ok(src.includes('uploadSecurity'));
  const match = (mime, list) => list.some((p) => (p.endsWith('*') ? mime.startsWith(p.slice(0, -1)) : mime === p));
  const ok = (mime) => !match(mime, sec.deniedTypes) && match(mime, sec.allowedTypes);
  for (const bad of ['application/x-httpd-php', 'text/html', 'image/svg+xml', 'application/x-sh', 'application/x-msdownload', 'text/javascript']) assert.equal(ok(bad), false, bad);
  for (const good of ['image/png', 'video/mp4', 'application/pdf', 'text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']) assert.equal(ok(good), true, good);
  assert.ok(cfg.upload.config.sizeLimit > 0);
});
