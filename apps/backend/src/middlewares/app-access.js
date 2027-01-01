'use strict';

/**
 * SaaS only: blocks app data APIs when the organization has no subscription for that app,
 * makes them read-only after a trial or paid period ends, and locks them after the grace period.
 * Runs after jwt-auth (needs ctx.state.orgId). Internal deployments skip it entirely.
 */

const { isSaas } = require('../utils/platform');
const { getOrgAccess } = require('../utils/saas-access');

// API prefix → apps that unlock it. Shared resources open with any of the listed apps.
const RESOURCE_APPS = {
  'lead-companies': ['crm'],
  contacts: ['crm'],
  deals: ['crm'],
  proposals: ['crm'],
  meetings: ['crm'],
  'crm-activities': ['crm'],
  'client-accounts': ['crm', 'pm'],
  // Billing is one set of data for Grow and Fudge Invoice: either app opens it.
  invoices: ['crm', 'invoice'],
  'invoice-customers': ['crm', 'invoice'],
  'invoice-items': ['crm', 'invoice'],
  'invoice-payments': ['crm', 'invoice'],
  'invoice-settings': ['crm', 'invoice'],
  'invoice-recurrings': ['invoice'],
  'invoice-reports': ['crm', 'invoice'],
  projects: ['crm', 'pm'],
  tasks: ['crm', 'pm'],
  documents: ['crm', 'pm'],
  // Grow configuration + data tools (G2, G1, G4): same plan rules as the CRM data they change.
  'crm-pipelines': ['crm'],
  'crm-custom-fields': ['crm'],
  'crm-imports': ['crm'],
  'crm-duplicates': ['crm'],
  'crm-merge': ['crm'],
  // Grow: assignment / SLA (G5), settings (GF4, read by Work for industries), analytics (G15),
  // catalogue + quotes (G13)
  'crm-assignment-rules': ['crm'],
  'crm-lead-sla': ['crm'],
  'crm-settings': ['crm', 'pm'],
  'crm-analytics': ['crm'],
  'crm-products': ['crm', 'invoice'], // one product list for both apps
  'crm-price-books': ['crm'],
  'crm-quotes': ['crm'],
  'crm-vertical-packs': ['crm'], // G22
  // Meta Lead Ads settings (G6). The webhook carries no user, so this middleware lets it through.
  'crm-meta': ['crm'],
  // Email sync, send and templates (G9). The OAuth callback and /email-track/* are public and check their own signature.
  'crm-email': ['crm'],
  'crm-calendar': ['crm'], // G9 calendar sync; the OAuth callback is public and checks its signed state
  // Lead capture settings (G7); the public /lead-capture endpoints check access themselves.
  'crm-lead-capture': ['crm'],
  // Saved views are used by both apps (W3 tasks, G3 Grow lists)
  'saved-views': ['crm', 'pm'],
  // Work: timesheets (W5), capacity (W6), portfolio (W11), retainers (W14), sprints (W7)
  timesheets: ['pm'],
  capacity: ['pm'],
  portfolio: ['pm'],
  'work-reports': ['pm'],
  retainers: ['pm'],
  sprints: ['pm'],
  'smart-triage': ['pm'], // W20 smart triage + meeting -> tasks
  'ai-capture': ['crm'], // G10 AI auto-capture
  'crm-enrichment': ['crm'], // G25 data enrichment + duplicate scan
  'crm-prospecting': ['crm'], // Find leads
  // Client portal controls (W10). The client-facing /api/portal/* has no team user and checks the
  // portal session and plan feature itself.
  'client-portal': ['pm'],
  // Work hierarchy (W1)
  workspaces: ['pm'],
  'task-lists': ['pm'],
  // My Day + Ask Work (W21)
  'my-day': ['pm'],
  // Intake (W13) settings; the public /api/intake endpoints check the org's access themselves
  'pm-intake': ['pm'],
  // Risk radar + scope-creep watcher (W19)
  'risk-radar': ['pm'],
  'scope-watch': ['pm'],
  // Weekly status reports (W17)
  'status-reports': ['pm'],
  // Project profitability (W22)
  profitability: ['pm'],
  // Goals / OKRs (W12). Fudge People will be added here when it reuses goals.
  goals: ['pm'],
  // Project docs (W8)
  'project-docs': ['pm'],
  // Approvals & proofing (W9); the client side lives under /api/portal/*
  proofs: ['pm'],
  // Ask Grow + Draft anything (G20)
  'ask-grow': ['crm'],
  // Cadences + booking page settings (G14); the public /api/booking endpoints check the org's access themselves
  'crm-cadences': ['crm'],
  'crm-booking-pages': ['crm'],
  // Workflows + event bus (P6); the CRM Automations canvas
  workflows: ['crm'],
  // Connect (C2): channels, conversations (+ SSE stream, messages). Public provider webhooks arrive in C4/C5.
  channels: ['connect'],
  conversations: ['connect'],
  messages: ['connect'],
  // Connect inbox (C6): notes, canned replies, presence, side panel, settings
  inbox: ['connect'],
  // Website chat (C11): settings need Connect; the public /connect-webchat/public/* endpoints have no user and check access themselves
  'connect-webchat': ['connect'],
  // Consent, retention, export/delete (C20)
  'connect-consent': ['connect'],
  'connect-meta': ['connect'], // Instagram + Messenger (C10): Admin/Owner checked in the controller; /connect-meta/webhook is public

  'connect-templates': ['connect'], // C7 WhatsApp templates: Manager+ manages (checked in the controller)
  'connect-email': ['connect'], // C12 email channel: Admin/Owner for setup; /connect-email/inbound/* is public (channel secret)
  'connect-sms': ['connect'], // C12 SMS channel (DLT): Admin/Owner for setup; /connect-sms/webhook/* is public (channel secret)
  'connect-whatsapp': ['connect'], // C5 Gupshup webhook (public, secret-verified in the controller)
  'connect-commerce': ['connect'], // C16 catalog, carts, UPI payment requests: roles checked in the controller; /payments/webhook/* is public (provider signature)
  'connect-flow': ['connect'], // Chatbot flows (C13): Manager+ checked in the controller
  'connect-ai': ['connect'], // C14 AI agent: Admin/Owner + Business plan checked in the controller
  'connect-billing': ['connect'], // C18 wallet, seats, top-ups: Admin/Owner checked in the controller
  'connect-analytics': ['connect'], // Connect inbox analytics (C19): Manager+ checked in the controller
  'connect-broadcasts': ['connect'], // Broadcast campaigns (C8): Manager+ checked in the controller
  // Fudge Ads: ad accounts, campaigns, ad sets, ads, creatives, audiences, reports and leads. Roles + plan limits are checked in the controller.
  ads: ['ads'],
  people: ['people'], // Fudge People: areas (own, team, HR, payroll) are checked in the controller
  // Built-in calling (G17). The public /crm-calling/webhook/* has no user and checks its own secret.
  'crm-calling': ['crm'],
  // WhatsApp thread on Grow records (G8). Connect access is checked inside the controller/util so Grow can show a clear state.
  'crm-whatsapp': ['crm'],
  'crm-sdr': ['crm'], // G12 AI SDR on WhatsApp
  'crm-call-coach': ['crm'], // G18 AI call coach + meeting summaries (SaaS only, checked in the controller)
  // Shared surfaces (tenant isolation hardening): open with any app the org has.
  'entity-attachments': ['crm', 'pm'],
  'direct-messages': ['crm', 'pm'],
  notifications: ['crm', 'pm', 'connect', 'invest', 'ads', 'people', 'invoice'],
};

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const RANK = { full: 3, read_only: 2, locked: 1, none: 0 };

function deny(ctx, status, code, message, apps) {
  ctx.status = status;
  ctx.body = { data: null, error: { status, name: 'AppAccessError', message, details: { code, apps } } };
}

module.exports = (_config, { strapi }) => {
  const saas = isSaas();
  return async (ctx, next) => {
    if (!saas || !ctx.path.startsWith('/api/')) return next();
    const resource = ctx.path.slice(5).split('/')[0];
    const apps = RESOURCE_APPS[resource];
    if (!apps || !ctx.state.user) return next();

    const orgId = ctx.state.orgId;
    if (!orgId) return deny(ctx, 403, 'NO_ORGANIZATION', 'Create or join an organization first.', apps);

    const access = await getOrgAccess(strapi, orgId);
    const best = apps
      .map((slug) => access[slug]?.access || 'none')
      .sort((a, b) => RANK[b] - RANK[a])[0];

    if (best === 'none') {
      return deny(ctx, 403, 'APP_NOT_SUBSCRIBED', 'Your organization has not added this app yet.', apps);
    }
    if (best === 'locked') {
      return deny(ctx, 402, 'APP_LOCKED', 'This app is locked. Choose a plan in Webfudge Accounts to unlock it.', apps);
    }
    if (best === 'read_only' && !READ_METHODS.has(ctx.method)) {
      return deny(ctx, 402, 'APP_READ_ONLY', 'This app is read-only until you choose a plan.', apps);
    }
    return next();
  };
};
