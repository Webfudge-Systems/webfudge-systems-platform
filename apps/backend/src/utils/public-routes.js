'use strict';

/**
 * Routes that are deliberately reachable without a Webfudge user session (SaaS). Everything else
 * under /api answers 401 to an anonymous caller (see middlewares/tenant-guard.js). Each entry must
 * validate its own key / token / session. The tenant suite (npm run test:tenant) fails on any
 * route that is neither guarded nor listed here.
 *
 * path:    full route path, ":param" = one segment, "*" = anything after.
 * methods: optional list; omitted = any method.
 * anon:    'reject' = a call with no key must be refused; 'open' = serves public data on purpose.
 */
const PUBLIC_ROUTES = [
  { path: '/api/auth/*', anon: 'open', reason: 'login, sign-up, e-mail verification, password reset (Strapi + Webfudge auth)' },
  { path: '/api/health*', anon: 'open', reason: 'uptime probes' },
  { path: '/api/apps', methods: ['GET'], anon: 'open', reason: 'public app catalogue (pricing page)' },
  { path: '/api/apps/:slug/modules', methods: ['GET'], anon: 'open', reason: 'public app catalogue (pricing page)' },
  { path: '/api/apps/calculate-pricing', methods: ['POST'], anon: 'open', reason: 'pricing calculator on the landing page' },
  { path: '/api/saas/catalog', methods: ['GET'], anon: 'open', reason: 'public plans and apps' },
  { path: '/api/saas/invitations/:token', methods: ['GET'], anon: 'open', reason: 'invite link preview: the token is the secret' },
  { path: '/api/saas/invitations/:token/register', methods: ['POST'], anon: 'open', reason: 'invitee sign-up: the token is the secret' },
  { path: '/api/invitations/accept', methods: ['POST'], anon: 'open', reason: 'invitation token in the body' },
  { path: '/api/invitations/validate/:token', methods: ['GET'], anon: 'open', reason: 'invitation token in the URL' },
  { path: '/api/billing/webhook', methods: ['POST'], anon: 'reject', reason: 'payment provider webhook, signature verified' },
  { path: '/api/portal/*', anon: 'open', reason: 'client portal: own portal session (magic link); request-link is anti-enumeration' },
  { path: '/api/connect-webchat/public/*', anon: 'open', reason: 'website chat widget: public widget key + visitor token' },
  { path: '/api/lead-capture/*', anon: 'reject', reason: 'lead capture webhooks: per-source capture token in the URL' },
  { path: '/api/intake/*', anon: 'reject', reason: 'Work intake forms and e-mail intake: channel secret' },
  { path: '/api/booking/:slug', anon: 'open', reason: 'public booking page: page slug' },
  { path: '/api/connect-meta/webhook', anon: 'reject', reason: 'Instagram + Messenger webhook (C10): verify token (GET) + X-Hub-Signature-256 (POST)' },
  { path: '/api/connect-whatsapp/webhook/:channelId/:secret', anon: 'reject', reason: 'Gupshup WhatsApp callbacks (C5): per-channel URL secret + optional HMAC signature' },
  { path: '/api/connect-email/inbound/:channelId/:secret', methods: ['POST'], anon: 'reject', reason: 'Inbound e-mail from a forwarding address / inbound-parse service (C12): per-channel URL secret' },
  { path: '/api/connect-commerce/payments/webhook/:provider', methods: ['POST'], anon: 'reject', reason: 'UPI / payment-link status webhook (C16): provider signature verified (Razorpay X-Razorpay-Signature)' },
  { path: '/api/connect-sms/webhook/:channelId/:secret', anon: 'reject', reason: 'SMS provider inbound + delivery-report callbacks (C12): per-channel URL secret' },
  { path: '/api/crm-meta/webhook', anon: 'reject', reason: 'Meta Lead Ads webhook: verify token + signature' },
  { path: '/api/crm-email/oauth/callback/:provider', methods: ['GET'], anon: 'open', reason: 'Gmail / Outlook OAuth redirect: signed state' },
  { path: '/api/crm-calendar/oauth/callback/:provider', methods: ['GET'], anon: 'open', reason: 'Google Calendar / Outlook calendar OAuth redirect (G9): signed state' },
  { path: '/api/email-track/*', methods: ['GET'], anon: 'open', reason: 'email open pixel and click redirect: random tracking id; the click link is HMAC signed' },
  { path: '/api/crm-meta/oauth/callback', methods: ['GET'], anon: 'open', reason: 'Meta OAuth redirect: signed state' },
  { path: '/api/crm-calling/webhook/:provider/:token', anon: 'reject', reason: 'telephony provider callbacks (Exotel / Knowlarity): per-org secret in the URL + provider account check' },
];

const escape = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
const toRegex = (pattern) =>
  new RegExp('^' + escape(pattern).replace(/:[A-Za-z_]+/g, '[^/]+').replace(/\*/g, '.*') + '/?$');
const COMPILED = PUBLIC_ROUTES.map((r) => ({ ...r, re: toRegex(r.path) }));

/** Matching entry for a request path (and method), or undefined. */
function findPublicRoute(method, path) {
  const m = String(method || 'GET').toUpperCase();
  return COMPILED.find((r) => r.re.test(path) && (!r.methods || r.methods.includes(m) || m === 'OPTIONS'));
}

module.exports = { PUBLIC_ROUTES, findPublicRoute };
