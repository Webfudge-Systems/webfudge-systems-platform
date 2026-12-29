'use strict';

/**
 * Brute-force protection for the unauthenticated auth endpoints (login, signup, email codes,
 * password reset). Fixed-window, in-memory, per API instance (same trade-off as lead-capture).
 * Two buckets per request: one per client IP and one per target account, so a single address
 * cannot hammer many accounts and many addresses cannot hammer one account.
 *
 * The integration tests sign up many users from one address, so it is off when NODE_ENV=test
 * unless AUTH_RATE_LIMIT_FORCE=true (used by the limiter's own test).
 */

const { hit } = require('../utils/lead-capture/rate-limit');

const MINUTE = 60 * 1000;

// path -> [ip limit, per-account limit, window]
const RULES = {
  '/api/auth/login': { ip: 20, account: 8, windowMs: 15 * MINUTE },
  '/api/auth/signup': { ip: 10, account: 3, windowMs: 60 * MINUTE },
  '/api/auth/verify-email': { ip: 20, account: 8, windowMs: 15 * MINUTE },
  '/api/auth/resend-code': { ip: 10, account: 5, windowMs: 15 * MINUTE },
  '/api/auth/password/forgot': { ip: 10, account: 5, windowMs: 15 * MINUTE },
  '/api/auth/password/reset': { ip: 20, account: 8, windowMs: 15 * MINUTE },
};

// Behind a load balancer the last X-Forwarded-For entry is the one it appended; earlier ones are client-supplied.
function clientIp(ctx) {
  const fwd = String(ctx.request.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  return (fwd[fwd.length - 1] || ctx.request.ip || 'unknown').slice(0, 64);
}

function tooMany(ctx, retryAfterSec) {
  ctx.status = 429;
  ctx.set('Retry-After', String(retryAfterSec));
  ctx.body = {
    data: null,
    error: { status: 429, name: 'TooManyRequestsError', message: 'Too many attempts. Please wait a few minutes and try again.', details: { retryAfterSec } },
  };
}

module.exports = () => async (ctx, next) => {
  const rule = ctx.method === 'POST' ? RULES[ctx.path.replace(/\/+$/, '')] : null;
  if (!rule || (process.env.NODE_ENV === 'test' && process.env.AUTH_RATE_LIMIT_FORCE !== 'true')) return next();

  const byIp = hit(`auth:${ctx.path}:ip:${clientIp(ctx)}`, rule.ip, rule.windowMs);
  if (!byIp.allowed) return tooMany(ctx, byIp.retryAfterSec);

  const body = ctx.request.body || {};
  const who = String(body.identifier || body.email || '').trim().toLowerCase().slice(0, 200);
  if (who) {
    const byAccount = hit(`auth:${ctx.path}:acct:${who}`, rule.account, rule.windowMs);
    if (!byAccount.allowed) return tooMany(ctx, byAccount.retryAfterSec);
  }
  return next();
};
