'use strict';

/**
 * One codebase, two deployments:
 *   internal: Webfudge's own CRM/PM (current production data)
 *   saas:     the customer-facing product (separate database, Redis, S3, secrets)
 *
 * Set PLATFORM_MODE on the API service. Unset means "internal" so the existing
 * production deployment keeps working without any env change.
 */

const MODES = ['internal', 'saas'];

// Development and test only. Production refuses to start without JWT_SECRET.
const LEGACY_FALLBACK_JWT_SECRET = 'myJwtSecret123456789012345678901234567890';

function platformMode() {
  const raw = (process.env.PLATFORM_MODE || 'internal').trim().toLowerCase();
  if (!MODES.includes(raw)) {
    throw new Error(`PLATFORM_MODE must be one of ${MODES.join(', ')} (got "${process.env.PLATFORM_MODE}")`);
  }
  return raw;
}

function isSaas() {
  return platformMode() === 'saas';
}

function jwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (isSaas()) {
    throw new Error('JWT_SECRET must be set when PLATFORM_MODE=saas');
  }
  // The fallback is public in the repo, so anyone could forge a login token with it. Never use it in production.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set in production (the built-in development fallback is public).');
  }
  return LEGACY_FALLBACK_JWT_SECRET;
}

module.exports = { MODES, platformMode, isSaas, jwtSecret };
