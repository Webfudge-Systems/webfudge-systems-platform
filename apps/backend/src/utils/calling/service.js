'use strict';

/**
 * G17 built-in calling: settings, click-to-call, provider webhook processing, call log, timeline, stats.
 * Org-scoped everywhere; provider credentials stay encrypted and are only decrypted here, never returned.
 * G18 (AI call coach) hooks in at `afterCallCompleted` and the nullable transcript / summary fields.
 */
const crypto = require('node:crypto');
const { encryptCredentials, decryptCredentials, maskCredentials } = require('../connect-crypto');
const { normalizePhone } = require('../crm-dedupe');
const { ingestLead, findExistingLead, phoneVariants } = require('../lead-ingest');
const { PROVIDERS, ProviderError, getAdapter } = require('./providers');

const CONFIG_UID = 'api::crm-calling-config.crm-calling-config';
const AGENT_UID = 'api::crm-calling-agent.crm-calling-agent';
const CALL_UID = 'api::crm-call.crm-call';
const ACTIVITY_UID = 'api::crm-activity.crm-activity';
const LEAD_UID = 'api::lead-company.lead-company';
const CONTACT_UID = 'api::contact.contact';
const DEAL_UID = 'api::deal.deal';

const TERMINAL = ['completed', 'no_answer', 'busy', 'failed', 'canceled', 'missed'];
const RANK = { initiated: 0, ringing: 1, in_progress: 2, completed: 3, no_answer: 3, busy: 3, failed: 3, canceled: 3, missed: 3 };
const OUTCOMES = ['connected', 'interested', 'not_interested', 'callback', 'voicemail', 'wrong_number', 'no_answer', 'do_not_call'];
const OUTCOME_LABEL = { connected: 'Connected', interested: 'Interested', not_interested: 'Not interested', callback: 'Call back later', voicemail: 'Left voicemail', wrong_number: 'Wrong number', no_answer: 'No answer', do_not_call: 'Do not call' };

class CallError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const str = (v, max = 255) => (v == null ? '' : String(v).trim().slice(0, max));
const personName = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ').trim() || u?.username || u?.email || 'Someone';

// ─── Settings ───────────────────────────────────────────────────────────────

const webhookBase = () => String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const webhookUrl = (cfg) => (cfg?.webhookToken && webhookBase() ? `${webhookBase()}/api/crm-calling/webhook/${cfg.provider}/${cfg.webhookToken}` : null);

async function getConfig(strapi, orgId) {
  const rows = await strapi.db.query(CONFIG_UID).findMany({ where: { organization: orgId }, limit: 1 });
  return rows[0] || null;
}

function credsOf(cfg) {
  try {
    return cfg?.credentialsEnc ? decryptCredentials(cfg.credentialsEnc) : {};
  } catch {
    throw new CallError(500, 'CREDENTIALS_UNREADABLE', 'Stored telephony credentials could not be read. Save them again.');
  }
}

const missingFields = (provider, creds) => getAdapter(provider).fields.filter((f) => !f.optional && !str(creds[f.name])).map((f) => f.name);

/** Settings as the UI sees them: masked credential hints, webhook URL, readiness. Never the secrets. */
function publicConfig(cfg) {
  if (!cfg) return null;
  const creds = credsOf(cfg);
  return {
    provider: cfg.provider,
    enabled: !!cfg.enabled,
    virtualNumber: cfg.virtualNumber || '',
    recordCalls: cfg.recordCalls !== false,
    missedCallToLead: cfg.missedCallToLead !== false,
    credentials: maskCredentials(creds),
    missingFields: missingFields(cfg.provider, creds),
    webhookUrl: webhookUrl(cfg),
  };
}

async function saveConfig(strapi, orgId, input) {
  const provider = str(input.provider);
  if (!PROVIDERS.includes(provider)) throw new CallError(400, 'BAD_PROVIDER', `provider must be one of ${PROVIDERS.join(', ')}`);
  const existing = await getConfig(strapi, orgId);
  // Same provider: blank credential fields keep what is stored. Switching provider starts clean.
  const prev = existing && existing.provider === provider ? credsOf(existing) : {};
  const next = { ...prev };
  for (const f of getAdapter(provider).fields) {
    const v = str(input.credentials?.[f.name], 500);
    if (v) next[f.name] = v;
  }
  const virtualNumber = input.virtualNumber !== undefined ? str(input.virtualNumber, 32) : existing?.virtualNumber || '';
  if (virtualNumber && !normalizePhone(virtualNumber)) throw new CallError(400, 'BAD_NUMBER', 'The calling number is not a valid phone number');
  const data = {
    organization: orgId,
    provider,
    credentialsEnc: encryptCredentials(next),
    virtualNumber: virtualNumber ? normalizePhone(virtualNumber) : null,
    recordCalls: input.recordCalls !== undefined ? !!input.recordCalls : existing?.recordCalls !== false,
    missedCallToLead: input.missedCallToLead !== undefined ? !!input.missedCallToLead : existing?.missedCallToLead !== false,
    webhookToken: input.rotateToken || !existing?.webhookToken || existing.provider !== provider ? crypto.randomBytes(24).toString('hex') : existing.webhookToken,
  };
  const wantEnabled = input.enabled !== undefined ? !!input.enabled : !!existing?.enabled;
  if (wantEnabled) {
    const missing = missingFields(provider, next);
    if (missing.length || !data.virtualNumber) throw new CallError(400, 'INCOMPLETE_SETTINGS', 'Fill in the provider credentials and the calling number before turning calling on.', { missing: [...missing, ...(data.virtualNumber ? [] : ['virtualNumber'])] });
  }
  data.enabled = wantEnabled;
  const row = existing ? await strapi.db.query(CONFIG_UID).update({ where: { id: existing.id }, data }) : await strapi.db.query(CONFIG_UID).create({ data });
  return row;
}

async function listAgents(strapi, orgId) {
  const members = await strapi.db.query('api::organization-user.organization-user').findMany({ where: { organization: orgId }, populate: { user: true }, limit: 500 });
  const rows = await strapi.db.query(AGENT_UID).findMany({ where: { organization: orgId }, populate: { user: true }, limit: 500 });
  const phoneBy = new Map(rows.map((r) => [r.user?.id, r.phone]));
  return members.filter((m) => m.user).map((m) => ({ userId: m.user.id, name: personName(m.user), phone: phoneBy.get(m.user.id) || '' }));
}

async function setAgentPhone(strapi, orgId, userId, phone) {
  const member = await strapi.db.query('api::organization-user.organization-user').findOne({ where: { organization: orgId, user: userId } });
  if (!member) throw new CallError(404, 'NOT_A_MEMBER', 'That person is not in this organization');
  const existing = await strapi.db.query(AGENT_UID).findOne({ where: { organization: orgId, user: userId } });
  const raw = str(phone, 32);
  if (!raw) {
    if (existing) await strapi.db.query(AGENT_UID).delete({ where: { id: existing.id } });
    return '';
  }
  const e164 = normalizePhone(raw);
  if (!e164) throw new CallError(400, 'BAD_NUMBER', 'That is not a valid phone number');
  if (existing) await strapi.db.query(AGENT_UID).update({ where: { id: existing.id }, data: { phone: e164 } });
  else await strapi.db.query(AGENT_UID).create({ data: { organization: orgId, user: userId, phone: e164 } });
  return e164;
}

// ─── Records ────────────────────────────────────────────────────────────────

/** Resolve a lead / contact / deal in this org to the person to ring. Throws 404 for another org's record. */
async function resolveTarget(strapi, orgId, { leadCompanyId, contactId, dealId }) {
  let lead = null; let contact = null; let deal = null;
  if (dealId) {
    deal = await strapi.db.query(DEAL_UID).findOne({ where: { id: dealId, organization: orgId }, populate: { leadCompany: true, contact: true } });
    if (!deal) throw new CallError(404, 'NOT_FOUND', 'Deal not found');
    lead = deal.leadCompany || null;
    contact = deal.contact || null;
  }
  if (contactId) {
    contact = await strapi.db.query(CONTACT_UID).findOne({ where: { id: contactId, organization: orgId }, populate: { leadCompany: true } });
    if (!contact) throw new CallError(404, 'NOT_FOUND', 'Contact not found');
    lead = contact.leadCompany || lead;
  }
  if (leadCompanyId) {
    lead = await strapi.db.query(LEAD_UID).findOne({ where: { id: leadCompanyId, organization: orgId } });
    if (!lead) throw new CallError(404, 'NOT_FOUND', 'Lead not found');
  }
  if (!lead && !contact) throw new CallError(400, 'NO_TARGET', 'Choose a lead, contact or deal to call');
  // A contact's own number wins; otherwise the lead's.
  const phone = normalizePhone(contact?.phone) || normalizePhone(lead?.phone);
  const label = contact ? personName(contact).replace(/^Someone$/, '') || lead?.companyName : lead?.companyName;
  return { lead, contact, deal, phone, label: label || 'customer', doNotCall: !!(contact?.doNotCall || lead?.doNotCall) };
}

async function setDoNotCall(strapi, orgId, { leadCompanyId, contactId, value }) {
  const uid = contactId ? CONTACT_UID : LEAD_UID;
  const id = contactId || leadCompanyId;
  const row = await strapi.db.query(uid).findOne({ where: { id, organization: orgId } });
  if (!row) throw new CallError(404, 'NOT_FOUND', 'Record not found');
  await strapi.db.query(uid).update({ where: { id }, data: { doNotCall: !!value } });
  return !!value;
}

// ─── Timeline ───────────────────────────────────────────────────────────────

function fmtDuration(sec) {
  const s = Number(sec) || 0;
  return s >= 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`;
}

function callSummary(c, label) {
  const who = label ? ` ${c.direction === 'inbound' ? 'from' : 'to'} ${label}` : '';
  if (c.status === 'completed') return `${c.direction === 'inbound' ? 'Incoming' : 'Outgoing'} call${who} · ${fmtDuration(c.durationSec)}${c.outcome ? ` · ${OUTCOME_LABEL[c.outcome] || c.outcome}` : ''}`;
  if (c.status === 'missed' || (c.direction === 'inbound' && c.status === 'no_answer')) return `Missed call${who}`;
  const word = { no_answer: 'not answered', busy: 'busy', failed: 'failed', canceled: 'cancelled' }[c.status] || c.status;
  return `Outgoing call${who} · ${word}`;
}

const callMeta = (c) => ({ call: { id: c.id, direction: c.direction, status: c.status, durationSec: c.durationSec || 0, recordingUrl: c.recordingUrl || null, outcome: c.outcome || null, notes: c.notes || null } });

/** One row on the contact (or lead) and, when the call came from a deal, one on the deal. */
async function writeActivities(strapi, call, label) {
  const base = { organization: call.organization, actor: call.agent || null, action: 'call', summary: callSummary(call, label).slice(0, 500), meta: callMeta(call) };
  const rows = [];
  const lead = call.leadCompany || null;
  if (call.contact) rows.push({ ...base, subjectType: 'contact', subjectId: call.contact, leadCompany: lead });
  else if (lead) rows.push({ ...base, subjectType: 'lead_company', subjectId: lead, leadCompany: lead });
  if (call.deal) rows.push({ ...base, subjectType: 'deal', subjectId: call.deal, leadCompany: lead });
  const ids = [];
  for (const data of rows) ids.push((await strapi.entityService.create(ACTIVITY_UID, { data })).id);
  return ids;
}

async function refreshActivities(strapi, call, label) {
  for (const id of call.activityIds || []) {
    await strapi.entityService.update(ACTIVITY_UID, id, { data: { summary: callSummary(call, label).slice(0, 500), meta: callMeta(call) } }).catch(() => {});
  }
}

// ─── Shape ──────────────────────────────────────────────────────────────────

const POPULATE = { agent: { fields: ['id', 'firstName', 'lastName', 'username', 'email'] }, leadCompany: { fields: ['id', 'companyName', 'doNotCall'] }, contact: { fields: ['id', 'firstName', 'lastName', 'doNotCall'] }, deal: { fields: ['id', 'name'] } };

function shape(c) {
  return {
    id: c.id,
    direction: c.direction,
    status: c.status,
    provider: c.provider,
    fromNumber: c.fromNumber,
    toNumber: c.toNumber,
    startedAt: c.startedAt || c.createdAt,
    answeredAt: c.answeredAt,
    endedAt: c.endedAt,
    durationSec: c.durationSec || 0,
    recordingUrl: c.recordingUrl || null,
    outcome: c.outcome || null,
    notes: c.notes || '',
    error: c.error || null,
    transcript: c.transcript || null,
    summary: c.summary || null,
    coachStatus: c.coachStatus || null, // G18
    coachScore: c.aiCoach?.scriptScore ?? null,
    agent: c.agent ? { id: c.agent.id, name: personName(c.agent) } : null,
    leadCompany: c.leadCompany ? { id: c.leadCompany.id, name: c.leadCompany.companyName } : null,
    contact: c.contact ? { id: c.contact.id, name: personName(c.contact).replace(/^Someone$/, 'Contact') } : null,
    deal: c.deal ? { id: c.deal.id, name: c.deal.name } : null,
  };
}

async function loadCall(strapi, orgId, id) {
  const c = await strapi.db.query(CALL_UID).findOne({ where: { id, organization: orgId }, populate: POPULATE });
  if (!c) throw new CallError(404, 'NOT_FOUND', 'Call not found');
  return c;
}

// ─── Click-to-call ──────────────────────────────────────────────────────────

async function placeCall(strapi, { orgId, userId, leadCompanyId, contactId, dealId }) {
  const cfg = await getConfig(strapi, orgId);
  if (!cfg || !cfg.enabled) throw new CallError(409, 'CALLING_NOT_CONFIGURED', 'Calling is not turned on for this organization yet. An admin can set it up in Settings → Calling.');
  const agentRow = await strapi.db.query(AGENT_UID).findOne({ where: { organization: orgId, user: userId } });
  if (!agentRow?.phone) throw new CallError(409, 'AGENT_NUMBER_MISSING', 'Add your own phone number in Settings → Calling so we can ring you first.');
  const t = await resolveTarget(strapi, orgId, { leadCompanyId, contactId, dealId });
  if (t.doNotCall) throw new CallError(409, 'DO_NOT_CALL', `${t.label} is marked do-not-call. Clear the flag first if they agreed to be contacted.`);
  if (!t.phone) throw new CallError(400, 'NO_PHONE', `${t.label} has no valid phone number.`);

  const recent = await strapi.db.query(CALL_UID).findMany({
    where: { organization: orgId, agent: userId, toNumber: t.phone, status: { $in: ['initiated', 'ringing', 'in_progress'] }, createdAt: { $gt: new Date(Date.now() - 60000) } },
    limit: 1,
  });
  if (recent[0]) throw new CallError(409, 'CALL_IN_PROGRESS', 'A call to this number was just started. Pick up your phone.');

  const creds = credsOf(cfg);
  const row = await strapi.db.query(CALL_UID).create({
    data: { organization: orgId, agent: userId, leadCompany: t.lead?.id || null, contact: t.contact?.id || null, deal: t.deal?.id || null, provider: cfg.provider, direction: 'outbound', status: 'initiated', fromNumber: agentRow.phone, toNumber: t.phone, startedAt: new Date() },
  });
  try {
    const { providerCallId } = await getAdapter(cfg.provider).connect({ creds, agent: agentRow.phone, customer: t.phone, callerId: cfg.virtualNumber, record: cfg.recordCalls !== false, callbackUrl: webhookUrl(cfg) });
    await strapi.db.query(CALL_UID).update({ where: { id: row.id }, data: { providerCallId } });
  } catch (err) {
    await strapi.db.query(CALL_UID).update({ where: { id: row.id }, data: { status: 'failed', endedAt: new Date(), error: String(err.message || err).slice(0, 500) } });
    if (err instanceof ProviderError) throw new CallError(err.status || 502, err.code, err.message);
    throw err;
  }
  return shape(await loadCall(strapi, orgId, row.id));
}

// ─── Webhook ────────────────────────────────────────────────────────────────

const locks = new Map();
async function withLock(key, fn) {
  const prev = locks.get(key) || Promise.resolve();
  const run = prev.catch(() => {}).then(fn);
  locks.set(key, run);
  try { return await run; } finally { if (locks.get(key) === run) locks.delete(key); }
}

async function configForWebhook(strapi, provider, token) {
  if (!PROVIDERS.includes(provider) || !/^[a-f0-9]{48}$/.test(String(token || ''))) return null;
  const rows = await strapi.db.query(CONFIG_UID).findMany({ where: { webhookToken: token, provider }, limit: 2 });
  const cfg = rows[0];
  if (!cfg || !cfg.webhookToken || !crypto.timingSafeEqual(Buffer.from(cfg.webhookToken), Buffer.from(String(token)))) return null;
  return cfg;
}

async function matchCustomer(strapi, orgId, phone) {
  if (!phone) return { leadId: null, contactId: null };
  const hit = await findExistingLead(strapi, orgId, null, phone);
  if (!hit) return { leadId: null, contactId: null };
  const contacts = await strapi.db.query(CONTACT_UID).findMany({ where: { organization: orgId, leadCompany: hit.lead.id, phone: { $in: phoneVariants(phone) } }, limit: 1 });
  const contact = contacts[0];
  return { leadId: hit.lead.id, contactId: contact?.id || null };
}

async function agentByPhone(strapi, orgId, phone) {
  if (!phone) return null;
  const e164 = normalizePhone(phone);
  if (!e164) return null;
  const rows = await strapi.db.query(AGENT_UID).findMany({ where: { organization: orgId, phone: e164 }, populate: { user: true }, limit: 1 });
  return rows[0]?.user?.id || null;
}

/** Process one provider callback. Idempotent: a repeated delivery changes nothing. */
async function handleWebhook(strapi, { provider, token, query, body }) {
  const cfg = await configForWebhook(strapi, provider, token);
  if (!cfg) throw new CallError(404, 'NOT_FOUND', 'Not Found');
  const adapter = getAdapter(provider);
  const ev = adapter.parseWebhook({ query, body });
  if (!ev.providerCallId) throw new CallError(400, 'NO_CALL_ID', 'The callback has no call id');
  if (!adapter.verifyWebhook({ creds: credsOf(cfg), event: ev })) throw new CallError(403, 'ACCOUNT_MISMATCH', 'The callback belongs to a different provider account');
  const orgId = cfg.organization?.id ?? (await strapi.db.query(CONFIG_UID).findOne({ where: { id: cfg.id }, populate: { organization: true } })).organization.id;

  return withLock(`${orgId}:${ev.providerCallId}`, async () => {
    let call = await strapi.db.query(CALL_UID).findOne({ where: { organization: orgId, providerCallId: ev.providerCallId } });
    let created = false;
    const customer = normalizePhone(ev.customerNumber);
    if (!call) {
      const m = await matchCustomer(strapi, orgId, customer);
      call = await strapi.db.query(CALL_UID).create({
        data: { organization: orgId, provider, providerCallId: ev.providerCallId, direction: ev.direction, status: 'initiated', fromNumber: ev.from || null, toNumber: ev.to || null, leadCompany: m.leadId, contact: m.contactId, agent: await agentByPhone(strapi, orgId, ev.agentNumber), startedAt: ev.startedAt || new Date() },
      });
      created = true;
    }

    let status = ev.status;
    if (call.direction === 'inbound' && ['no_answer', 'busy', 'failed', 'canceled'].includes(status)) status = 'missed';
    if (call.direction === 'inbound' && status === 'completed' && !ev.durationSec) status = 'missed';
    const patch = {};
    if ((RANK[status] ?? 0) > (RANK[call.status] ?? 0)) patch.status = status;
    if (ev.durationSec > (call.durationSec || 0)) patch.durationSec = ev.durationSec;
    if (ev.recordingUrl && !call.recordingUrl && cfg.recordCalls !== false) patch.recordingUrl = ev.recordingUrl;
    if (ev.endedAt && !call.endedAt && TERMINAL.includes(patch.status || call.status)) patch.endedAt = ev.endedAt;
    if (!call.answeredAt && (status === 'in_progress' || (status === 'completed' && ev.durationSec > 0))) patch.answeredAt = ev.startedAt || new Date();
    if (TERMINAL.includes(patch.status || call.status) && !call.endedAt && !patch.endedAt) patch.endedAt = new Date();
    if (Object.keys(patch).length) call = { ...call, ...(await strapi.db.query(CALL_UID).update({ where: { id: call.id }, data: patch })) };

    // Missed call from a stranger → new lead (deduped by phone; the call id makes a retried callback a no-op).
    if (call.direction === 'inbound' && call.status === 'missed' && !call.leadCompany && cfg.missedCallToLead !== false && customer) {
      try {
        const r = await ingestLead(strapi, { orgId, source: 'PHONE_CALL', sourceLabel: 'Missed call', sourceKey: 'phone-call', externalId: `call:${call.providerCallId}`, sourceDetails: { provider, callId: call.id }, lead: { phone: customer, message: 'Called and nobody picked up. Call them back.' } });
        const contactId = r.contactId || null;
        call = { ...call, ...(await strapi.db.query(CALL_UID).update({ where: { id: call.id }, data: { leadCompany: r.leadCompanyId, contact: contactId } })), leadCompany: r.leadCompanyId, contact: contactId };
      } catch (err) {
        strapi.log.warn(`[calling] missed-call lead failed: ${err.message}`);
      }
    }

    const full = await loadCall(strapi, orgId, call.id);
    const label = full.contact ? shape(full).contact.name : full.leadCompany?.companyName || ev.customerNumber;
    const flat = { ...full, organization: orgId, agent: full.agent?.id || null, leadCompany: full.leadCompany?.id || null, contact: full.contact?.id || null, deal: full.deal?.id || null };
    const terminal = TERMINAL.includes(full.status);
    let ids = Array.isArray(full.activityIds) ? full.activityIds : [];
    if (terminal && !ids.length && (flat.leadCompany || flat.contact)) {
      ids = await writeActivities(strapi, flat, label);
      await strapi.db.query(CALL_UID).update({ where: { id: full.id }, data: { activityIds: ids } });
      if (full.status === 'completed') await afterCallCompleted(strapi, { orgId, callId: full.id });
    } else if (terminal && ids.length && patch.recordingUrl) {
      await refreshActivities(strapi, { ...flat, activityIds: ids }, label);
    }
    return { status: created ? 'created' : Object.keys(patch).length ? 'updated' : 'duplicate', callId: full.id };
  });
}

/** G18 hook: runs once when a call completes. The AI call coach registers here later; nothing is built now. */
const completedHooks = [];
function onCallCompleted(fn) { completedHooks.push(fn); }
async function afterCallCompleted(strapi, info) {
  for (const fn of completedHooks) {
    try { await fn(strapi, info); } catch (err) { strapi.log.warn(`[calling] completed hook failed: ${err.message}`); }
  }
}

// ─── Outcome + notes ────────────────────────────────────────────────────────

async function saveOutcome(strapi, { orgId, callId, outcome, notes }) {
  const call = await loadCall(strapi, orgId, callId);
  const data = {};
  if (outcome !== undefined) {
    if (outcome && !OUTCOMES.includes(outcome)) throw new CallError(400, 'BAD_OUTCOME', `outcome must be one of ${OUTCOMES.join(', ')}`);
    data.outcome = outcome || null;
  }
  if (notes !== undefined) data.notes = str(notes, 5000);
  const row = await strapi.db.query(CALL_UID).update({ where: { id: callId }, data });
  if (data.outcome === 'do_not_call') {
    if (call.contact) await setDoNotCall(strapi, orgId, { contactId: call.contact.id, value: true });
    if (call.leadCompany) await setDoNotCall(strapi, orgId, { leadCompanyId: call.leadCompany.id, value: true });
  }
  const merged = { ...call, ...row, agent: call.agent?.id || null, leadCompany: call.leadCompany?.id || null, contact: call.contact?.id || null, deal: call.deal?.id || null };
  await refreshActivities(strapi, merged, call.contact ? shape(call).contact.name : call.leadCompany?.companyName);
  return shape(await loadCall(strapi, orgId, callId));
}

// ─── List + stats ───────────────────────────────────────────────────────────

async function listCalls(strapi, orgId, q) {
  const where = { organization: orgId };
  for (const [k, f] of [['leadCompanyId', 'leadCompany'], ['contactId', 'contact'], ['dealId', 'deal'], ['agentId', 'agent']]) if (/^\d+$/.test(String(q[k] ?? ''))) where[f] = Number(q[k]);
  if (['inbound', 'outbound'].includes(q.direction)) where.direction = q.direction;
  if (q.status && (RANK[q.status] !== undefined)) where.status = q.status;
  const pageSize = Math.min(Math.max(parseInt(q.pageSize, 10) || 25, 1), 100);
  const page = Math.max(parseInt(q.page, 10) || 1, 1);
  const [rows, total] = await Promise.all([
    strapi.db.query(CALL_UID).findMany({ where, populate: POPULATE, orderBy: { createdAt: 'desc' }, limit: pageSize, offset: (page - 1) * pageSize }),
    strapi.db.query(CALL_UID).count({ where }),
  ]);
  return { calls: rows.map(shape), total, page, pageSize };
}

async function stats(strapi, orgId, days = 30) {
  const d = Math.min(Math.max(parseInt(days, 10) || 30, 1), 365);
  const rows = await strapi.db.query(CALL_UID).findMany({ where: { organization: orgId, createdAt: { $gt: new Date(Date.now() - d * 864e5) } }, populate: { agent: { fields: ['id', 'firstName', 'lastName', 'username', 'email'] } }, limit: 10000 });
  const placed = rows.filter((r) => r.direction === 'outbound');
  const connected = rows.filter((r) => r.status === 'completed' && r.durationSec > 0);
  const byStatus = {}; const byOutcome = {}; const agents = new Map();
  for (const r of rows) {
    byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    if (r.outcome) byOutcome[r.outcome] = (byOutcome[r.outcome] || 0) + 1;
    if (r.agent) {
      const a = agents.get(r.agent.id) || { agentId: r.agent.id, name: personName(r.agent), calls: 0, connected: 0, talkSec: 0 };
      a.calls += 1;
      if (r.status === 'completed' && r.durationSec > 0) { a.connected += 1; a.talkSec += r.durationSec; }
      agents.set(r.agent.id, a);
    }
  }
  const talk = connected.reduce((s, r) => s + r.durationSec, 0);
  return {
    days: d,
    total: rows.length,
    outbound: placed.length,
    inbound: rows.length - placed.length,
    connected: connected.length,
    missed: rows.filter((r) => r.status === 'missed').length,
    connectRate: placed.length ? Math.round((placed.filter((r) => r.status === 'completed' && r.durationSec > 0).length / placed.length) * 100) : 0,
    talkSec: talk,
    avgDurationSec: connected.length ? Math.round(talk / connected.length) : 0,
    byStatus,
    byOutcome,
    agents: [...agents.values()].sort((a, b) => b.calls - a.calls),
  };
}

module.exports = {
  CallError, OUTCOMES, OUTCOME_LABEL, PROVIDERS,
  getConfig, publicConfig, saveConfig, listAgents, setAgentPhone, setDoNotCall,
  placeCall, handleWebhook, saveOutcome, listCalls, loadCall, shape, stats, onCallCompleted, fmtDuration,
};
