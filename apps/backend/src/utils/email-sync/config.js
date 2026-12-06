'use strict';

/**
 * G9 email sync: environment + signed tokens (SaaS only).
 *
 *   GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET            Google Cloud OAuth client (Gmail API enabled)
 *   MS_CLIENT_ID / MS_CLIENT_SECRET / MS_TENANT        Microsoft Entra app (MS_TENANT defaults to "common")
 *   PUBLIC_URL                                         public API origin (OAuth redirect + tracking links)
 *   CRM_APP_URL                                        Grow origin (where the OAuth callback sends the user back)
 *   CONNECT_CREDENTIALS_KEY                            32 bytes base64, encrypts the stored OAuth tokens (shared with Connect)
 *   EMAIL_TRACKING_SECRET                              optional, HMAC key for tracking links (falls back to CONNECT_CREDENTIALS_KEY)
 *   EMAIL_SEND_DAILY_CAP                               max CRM-sent emails per user per day (default 200)
 */
const crypto = require('node:crypto');

const PROVIDERS = ['google', 'microsoft'];

function emailConfig(env = process.env) {
  const publicUrl = String(env.PUBLIC_URL || '').replace(/\/+$/, '');
  return {
    publicUrl,
    crmUrl: String(env.CRM_APP_URL || 'http://localhost:3007').replace(/\/+$/, ''),
    google: { clientId: env.GOOGLE_CLIENT_ID || '', clientSecret: env.GOOGLE_CLIENT_SECRET || '' },
    microsoft: { clientId: env.MS_CLIENT_ID || '', clientSecret: env.MS_CLIENT_SECRET || '', tenant: env.MS_TENANT || 'common' },
    trackingSecret: env.EMAIL_TRACKING_SECRET || env.CONNECT_CREDENTIALS_KEY || '',
    dailyCap: Number(env.EMAIL_SEND_DAILY_CAP) || 200,
    redirectUri: (provider) => (publicUrl ? `${publicUrl}/api/crm-email/oauth/callback/${provider}` : ''),
  };
}

/** Names (never values) of the env vars missing for a provider. Empty = ready. */
function missingConfig(provider, cfg = emailConfig()) {
  const missing = [];
  if (provider === 'google') {
    if (!cfg.google.clientId) missing.push('GOOGLE_CLIENT_ID');
    if (!cfg.google.clientSecret) missing.push('GOOGLE_CLIENT_SECRET');
  } else if (provider === 'microsoft') {
    if (!cfg.microsoft.clientId) missing.push('MS_CLIENT_ID');
    if (!cfg.microsoft.clientSecret) missing.push('MS_CLIENT_SECRET');
  } else {
    missing.push('provider');
  }
  if (!cfg.publicUrl) missing.push('PUBLIC_URL');
  if (!process.env.CONNECT_CREDENTIALS_KEY) missing.push('CONNECT_CREDENTIALS_KEY');
  return missing;
}

// ─── HMAC-signed tokens (OAuth state, tracking links) ───────────────────────

function hmac(data, cfg = emailConfig()) {
  if (!cfg.trackingSecret) throw new Error('EMAIL_TRACKING_SECRET or CONNECT_CREDENTIALS_KEY is not set');
  return crypto.createHmac('sha256', cfg.trackingSecret).update(String(data)).digest('base64url');
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Signed, expiring token carrying a small JSON payload (OAuth state). */
function signState(payload, ttlMs = 15 * 60 * 1000, cfg = emailConfig(), now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: now + ttlMs })).toString('base64url');
  return `${body}.${hmac(body, cfg)}`;
}

function verifyState(token, cfg = emailConfig(), now = Date.now()) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig || !safeEqual(sig, hmac(body, cfg))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return data.exp > now ? data : null;
  } catch (_) {
    return null;
  }
}

module.exports = { PROVIDERS, emailConfig, missingConfig, hmac, safeEqual, signState, verifyState };
