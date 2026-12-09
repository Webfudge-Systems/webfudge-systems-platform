'use strict';

/**
 * Meta Conversions API for CRM: lead-quality feedback (ticket G21, SaaS only).
 *
 * When a lead that came from Meta Lead Ads changes status (or its deal is won/lost) we send the
 * mapped event to the org's Meta dataset (pixel) so campaigns optimise for real buyers. The user
 * data is normalised and SHA-256 hashed per Meta's rules; the Meta lead id goes unhashed. The CAPI
 * access token is AES-256-GCM encrypted (same key as the Lead Ads tokens) and never logged or
 * returned. Every attempt is logged in crm-capi-event; failures are retried by cron.
 */

const meta = require('@webfudge/meta-ads');
const { isSaas } = require('./platform');
const { normalizeEmail } = require('./crm-dedupe');
const { metaConfig, encryptToken, decryptToken, getConnection, CONNECTION_UID } = require('./meta-lead-ads');

const EVENT_UID = 'api::crm-capi-event.crm-capi-event';
const LEAD_UID = 'api::lead-company.lead-company';
const CONTACT_UID = 'api::contact.contact';
const MAX_ATTEMPTS = 5;
const DEFAULT_CURRENCY = 'INR';

/** Grow triggers that can be mapped to a Meta event. Lead status keys are added from the pipeline. */
const FIXED_TRIGGERS = [
  { key: 'deal.won', label: 'Deal won (sends the deal value)', value: true },
  { key: 'deal.lost', label: 'Deal lost', value: false },
];
const DEFAULT_MAPPING = { QUALIFIED: 'QualifiedLead', LOST: 'JunkLead', 'deal.won': 'Purchase' };

let fetchOverride = null;
/** Tests only: replace the HTTP layer so nothing ever reaches Meta. */
function setFetchImpl(fn) {
  fetchOverride = fn || null;
}

// ─── Hashing (Meta customer-information parameters) ──────────────────────────

const sha256 = (v) => meta.sha256Hex(v);
const clean = (v) => String(v ?? '').trim().toLowerCase();

function hashEmail(v) {
  const e = normalizeEmail(v);
  return e ? sha256(e) : null;
}
/** Digits only, country code included, no leading zeros or '+'. 10-digit numbers get 91 (India). */
function hashPhone(v, defaultCountry = '91') {
  let d = String(v ?? '').replace(/\D/g, '');
  if (!d) return null;
  d = d.replace(/^0+/, '');
  if (d.length === 10) d = defaultCountry + d;
  return d.length >= 8 && d.length <= 15 ? sha256(d) : null;
}
const hashText = (v) => {
  const t = clean(v).replace(/[^\p{L}\p{N}]/gu, '');
  return t ? sha256(t) : null;
};
const hashZip = (v) => {
  const t = clean(v).replace(/\s|-/g, '');
  return t ? sha256(t) : null;
};
const hashCountry = (v) => {
  const t = clean(v);
  return t.length === 2 ? sha256(t) : null;
};

/** user_data for one lead (+ optional contact). Returns { userData, matchKeys } without PII. */
function buildUserData(lead, contact) {
  const ud = {};
  const put = (k, v, asArray = true) => {
    if (v) ud[k] = asArray ? [v] : v;
  };
  put('em', hashEmail(contact?.email || lead.email));
  put('ph', hashPhone(contact?.phone || lead.phone));
  put('fn', hashText(contact?.firstName));
  put('ln', hashText(contact?.lastName && contact.lastName !== '-' ? contact.lastName : ''));
  put('ct', hashText(lead.city));
  put('st', hashText(lead.state));
  put('zp', hashZip(lead.zipCode));
  put('country', hashCountry(lead.country));
  put('external_id', sha256(`lead:${lead.id}`));
  if (lead.metaLeadId) ud.lead_id = String(lead.metaLeadId); // not hashed: it is Meta's own id
  if (!lead.metaLeadId && lead.metaAttribution?.ctwaClid) ud.ctwa_clid = String(lead.metaAttribution.ctwaClid); // C17: Click-to-WhatsApp click id, not hashed
  return { userData: ud, matchKeys: Object.keys(ud) };
}

/** The CAPI-for-CRM event body. `value` only for events that carry money. */
function buildEvent({ eventName, eventId, userData, time = Date.now(), value, currency }) {
  const ctwa = Boolean(userData?.ctwa_clid); // C17: business messaging event instead of a Lead Ads one
  const custom = { event_source: 'crm', lead_event_source: 'Webfudge Grow' };
  if (value != null && Number.isFinite(Number(value))) {
    custom.value = Number(value);
    custom.currency = currency || DEFAULT_CURRENCY;
  }
  return {
    event_name: eventName,
    event_time: Math.floor(Number(time) / 1000),
    event_id: eventId,
    action_source: ctwa ? 'business_messaging' : 'system_generated',
    ...(ctwa ? { messaging_channel: 'whatsapp' } : {}),
    user_data: userData,
    custom_data: custom,
  };
}

// ─── Config ──────────────────────────────────────────────────────────────────

/** Safe shape for the browser: never the token. */
function publicSettings(row, leadStatuses = []) {
  const triggers = [
    ...leadStatuses.map((s) => ({ key: String(s.key), label: `Lead status → ${s.label || s.key}`, value: false })),
    ...FIXED_TRIGGERS,
  ];
  const connected = Boolean(row);
  return {
    leadAdsConnected: connected && Boolean(row.userTokenEnc),
    enabled: Boolean(row?.capiEnabled),
    pixelId: row?.capiPixelId || '',
    hasToken: Boolean(row?.capiTokenEnc),
    testEventCode: row?.capiTestEventCode || '',
    currency: row?.capiCurrency || DEFAULT_CURRENCY,
    mapping: row?.capiMapping && typeof row.capiMapping === 'object' ? row.capiMapping : { ...DEFAULT_MAPPING },
    triggers,
    defaultMapping: DEFAULT_MAPPING,
  };
}

const EVENT_NAME_RE = /^[A-Za-z][A-Za-z0-9_ ]{0,39}$/;

/** Validate + normalise a settings PUT body. Returns { data } or { error }. */
function parseSettingsInput(body, cfg = metaConfig()) {
  const data = {};
  if (body.enabled !== undefined) data.capiEnabled = Boolean(body.enabled);
  if (body.pixelId !== undefined) {
    const id = String(body.pixelId).trim();
    if (id && !/^\d{5,20}$/.test(id)) return { error: 'The dataset (pixel) id is a number, e.g. 123456789012345.' };
    data.capiPixelId = id || null;
  }
  if (body.testEventCode !== undefined) {
    const c = String(body.testEventCode).trim();
    if (c && !/^[A-Za-z0-9_-]{3,40}$/.test(c)) return { error: 'Test event code looks wrong. Copy it from Events Manager → Test events.' };
    data.capiTestEventCode = c || null;
  }
  if (body.currency !== undefined) {
    const cur = String(body.currency).trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(cur)) return { error: 'Currency must be a 3-letter code such as INR.' };
    data.capiCurrency = cur;
  }
  if (body.accessToken !== undefined && String(body.accessToken).trim()) {
    if (!cfg.encryptionKey) return { error: 'META_TOKEN_ENCRYPTION_KEY is not set on this server.', status: 503 };
    data.capiTokenEnc = encryptToken(String(body.accessToken).trim(), cfg);
  }
  if (body.mapping !== undefined) {
    if (!body.mapping || typeof body.mapping !== 'object' || Array.isArray(body.mapping)) return { error: 'mapping must be an object.' };
    const mapping = {};
    for (const [k, v] of Object.entries(body.mapping)) {
      const name = String(v ?? '').trim();
      if (!name) continue;
      if (!EVENT_NAME_RE.test(name)) return { error: `"${name}" is not a valid event name (letters, numbers, spaces, underscore; max 40).` };
      mapping[String(k).slice(0, 60)] = name;
    }
    data.capiMapping = mapping;
  }
  return { data };
}

// ─── Sending ─────────────────────────────────────────────────────────────────

function clientFor(token, cfg) {
  return meta.createMetaClient(token, {
    graphVersion: cfg.graphVersion,
    baseUrl: cfg.baseUrl,
    appSecret: cfg.appSecret || undefined,
    ...(fetchOverride && { fetchImpl: fetchOverride }),
  });
}

/** POST events to the dataset. Throws MetaApiError on Graph errors. Never logs the token. */
async function postEvents(conn, events, { testEventCode } = {}) {
  const cfg = metaConfig();
  const token = decryptToken(conn.capiTokenEnc, cfg);
  if (!token) throw new Error('The Conversions API access token is missing or unreadable. Save it again in Settings.');
  const body = { data: events };
  if (testEventCode) body.test_event_code = testEventCode;
  return clientFor(token, cfg).graphRequest(`${conn.capiPixelId}/events`, {}, { method: 'POST', body });
}

const isConfigured = (conn) => Boolean(conn?.capiEnabled && conn.capiPixelId && conn.capiTokenEnc);

function errorText(err) {
  if (err instanceof meta.MetaApiError) {
    return err.isAuthError ? 'Meta rejected the access token (expired or missing permission).' : `Meta error ${err.code ?? ''}: ${err.message}`.slice(0, 500);
  }
  return String(err?.message || err).slice(0, 500);
}

/** Send one logged row (pending/failed). Updates the row; returns it. */
async function deliver(strapi, conn, row) {
  const attempts = Number(row.attempts || 0) + 1;
  try {
    const res = await postEvents(conn, [row.payload], { testEventCode: row.testMode ? conn.capiTestEventCode : undefined });
    return strapi.entityService.update(EVENT_UID, row.id, {
      data: { status: 'sent', attempts, sentAt: new Date().toISOString(), error: null, fbtraceId: res?.fbtrace_id || null },
    });
  } catch (err) {
    const permanent = err instanceof meta.MetaApiError && (err.isAuthError || err.status === 400);
    return strapi.entityService.update(EVENT_UID, row.id, {
      data: { status: permanent || attempts >= MAX_ATTEMPTS ? 'failed' : 'retry', attempts, error: errorText(err), fbtraceId: err?.fbtraceId || null },
    });
  }
}

/**
 * Log + send one mapped event for a lead. Idempotent per (org, lead, trigger): the same Meta
 * event_id is never created twice, so retries and repeated saves cannot double count.
 */
async function sendLeadEvent(strapi, conn, { orgId, lead, trigger, deal, time }) {
  const eventName = (conn.capiMapping && conn.capiMapping[trigger]) || null;
  if (!eventName) return { status: 'not_mapped' };
  const eventId = `grow:${orgId}:${lead.id}:${trigger}`;
  const existing = await strapi.entityService.findMany(EVENT_UID, { filters: { organization: orgId, eventId }, fields: ['id', 'status'], limit: 1 });
  if (existing[0]) return { status: 'duplicate', id: existing[0].id };

  const contacts = await strapi.entityService.findMany(CONTACT_UID, {
    filters: { organization: orgId, leadCompany: lead.id },
    sort: { isPrimaryContact: 'desc' },
    fields: ['firstName', 'lastName', 'email', 'phone'],
    limit: 1,
  });
  const { userData, matchKeys } = buildUserData(lead, contacts[0]);
  const money = trigger === 'deal.won' && deal ? Number(deal.value) : null;
  const currency = conn.capiCurrency || DEFAULT_CURRENCY;
  const payload = buildEvent({ eventName, eventId, userData, time: time || Date.now(), value: money, currency });
  const row = await strapi.entityService.create(EVENT_UID, {
    data: {
      organization: orgId, eventId, eventName, trigger, leadCompanyId: lead.id, dealId: deal?.id || null, metaLeadId: lead.metaLeadId ? String(lead.metaLeadId) : null,
      value: money, currency: money != null ? currency : null, matchKeys, status: 'pending', attempts: 0, testMode: false, payload,
    },
  });
  const done = await deliver(strapi, conn, row);
  return { status: done.status, id: row.id };
}

async function loadConn(strapi, orgId) {
  const conn = await getConnection(strapi, orgId);
  return isConfigured(conn) ? conn : null;
}

/** Hook: a lead was updated. Sends when the status changed on a Meta lead. Never throws. */
async function onLeadUpdated(strapi, { orgId, before, after }) {
  try {
    if (!isSaas() || !before || !after || !(after.metaLeadId || after.metaAttribution?.ctwaClid)) return null;
    if (before.status === after.status) return null;
    const conn = await loadConn(strapi, orgId);
    if (!conn) return null;
    return await sendLeadEvent(strapi, conn, { orgId, lead: after, trigger: String(after.status) });
  } catch (e) {
    strapi.log.warn(`[meta-capi] lead hook failed: ${e?.message || e}`);
    return null;
  }
}

/** Hook: a deal was updated. Sends deal.won / deal.lost for the deal's Meta lead. Never throws. */
async function onDealUpdated(strapi, { orgId, before, after }) {
  try {
    if (!isSaas() || !before || !after || before.stage === after.stage) return null;
    const trigger = after.stage === 'won' ? 'deal.won' : after.stage === 'lost' ? 'deal.lost' : null;
    if (!trigger) return null;
    const leadId = before.leadCompany?.id ?? before.leadCompany;
    if (!leadId) return null;
    const lead = await strapi.entityService.findOne(LEAD_UID, leadId, { populate: { organization: { fields: ['id'] } } });
    if (!lead || !(lead.metaLeadId || lead.metaAttribution?.ctwaClid) || Number(lead.organization?.id) !== Number(orgId)) return null;
    const conn = await loadConn(strapi, orgId);
    if (!conn) return null;
    return await sendLeadEvent(strapi, conn, { orgId, lead, trigger, deal: after });
  } catch (e) {
    strapi.log.warn(`[meta-capi] deal hook failed: ${e?.message || e}`);
    return null;
  }
}

/** Cron: retry rows left in 'retry'. Returns how many were attempted. */
async function retryDue(strapi) {
  const rows = await strapi.entityService.findMany(EVENT_UID, { filters: { status: 'retry' }, populate: { organization: { fields: ['id'] } }, limit: 100 });
  let n = 0;
  for (const row of rows) {
    const conn = await loadConn(strapi, Number(row.organization?.id));
    if (!conn) continue;
    await deliver(strapi, conn, row);
    n += 1;
  }
  return n;
}

/** Manual retry of one failed row (org-scoped by the caller). */
async function retryRow(strapi, conn, row) {
  return deliver(strapi, conn, { ...row, attempts: 0 });
}

/** Send a clearly-marked test event to Events Manager → Test events. Requires a test event code. */
async function sendTestEvent(strapi, conn, orgId) {
  if (!conn.capiTestEventCode) throw Object.assign(new Error('Add a test event code first (Events Manager → Test events).'), { code: 'NO_TEST_CODE' });
  const eventId = `grow:test:${orgId}:${Date.now()}`;
  const payload = buildEvent({
    eventName: 'QualifiedLead',
    eventId,
    userData: { em: [sha256('test@example.com')], external_id: sha256(`test:${orgId}`) },
  });
  const row = await strapi.entityService.create(EVENT_UID, {
    data: { organization: orgId, eventId, eventName: payload.event_name, trigger: 'test', matchKeys: Object.keys(payload.user_data), status: 'pending', attempts: 0, testMode: true, payload },
  });
  return deliver(strapi, conn, row);
}

/** Row shape for the browser (no payload, no hashes). */
function publicEvent(r) {
  return {
    id: r.id, eventName: r.eventName, trigger: r.trigger, leadCompanyId: r.leadCompanyId, dealId: r.dealId,
    value: r.value ?? null, currency: r.currency || null, matchKeys: r.matchKeys || [], status: r.status,
    attempts: r.attempts || 0, testMode: Boolean(r.testMode), sentAt: r.sentAt || null, error: r.error || null,
    createdAt: r.createdAt,
  };
}

module.exports = {
  EVENT_UID, CONNECTION_UID, MAX_ATTEMPTS, DEFAULT_MAPPING, FIXED_TRIGGERS,
  setFetchImpl, hashEmail, hashPhone, hashText, hashZip, hashCountry, buildUserData, buildEvent,
  publicSettings, parseSettingsInput, isConfigured, postEvents, sendLeadEvent, onLeadUpdated, onDealUpdated,
  retryDue, retryRow, sendTestEvent, publicEvent, errorText,
};
