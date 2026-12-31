'use strict';

/**
 * Connect (C13): runs chatbot flows against real conversations (and as a side-effect-free dry run).
 * Every query carries the organization id. Outbound messages go through C2's queueOutboundMessage (C20 gate applies).
 * Handler convention (shared with the C14 AI agent): conversation.metadata.automation = { handler: 'flow' | 'ai' | 'human', ... };
 * a flow only acts when the handler is empty or 'flow'.
 */
const core = require('./core');
const I = require('../connect-inbox');
const X = require('../connect-inbox-ext');
const { normalizePhone, normalizeEmail } = require('../connect-phone');
const { assertSafeUrl } = require('../workflows/ssrf');
const CF = require('../crm-custom-fields');

const UID = { flow: 'api::connect-flow.flow', version: 'api::connect-flow.flow-version', session: 'api::connect-flow.flow-session', step: 'api::connect-flow.flow-session-step' };
const q = (uid) => strapi.db.query(uid);
const LIVE = ['active', 'waiting_input', 'waiting_delay'];
const DEFAULT_TIMEOUT_MIN = () => Number(process.env.CONNECT_FLOW_SESSION_TIMEOUT_MIN) || 1440;
const deps = { fetch: (...a) => globalThis.fetch(...a), lookup: undefined, apiTimeoutMs: 5000 };
const flowErr = (status, message) => Object.assign(new Error(message), { status });

// ---- handler convention -------------------------------------------------------------------------
const handlerOf = (conv) => conv?.metadata?.automation?.handler || null;
async function setAutomation(convId, patch) {
  const fresh = await q(I.UID.conversation).findOne({ where: { id: convId } }); // re-read so webchat/C14 metadata is never clobbered
  const metadata = { ...(fresh?.metadata || {}) };
  if (patch === null) delete metadata.automation;
  else metadata.automation = patch;
  await q(I.UID.conversation).update({ where: { id: convId }, data: { metadata } });
}

// ---- plan limits --------------------------------------------------------------------------------
const FLOW_LIMITS = { free: 1, pro: 3, business: 20 };
async function flowLimit(orgId) {
  let tier = 'free';
  try { tier = (await require('../saas-access').getOrgAccess(strapi, orgId))?.connect?.tier || 'free'; } catch { /* default */ }
  const env = Number(process.env[`CONNECT_FLOW_LIMIT_${tier.toUpperCase()}`]);
  return { tier, limit: Number.isFinite(env) && env > 0 ? env : FLOW_LIMITS[tier] ?? FLOW_LIMITS.free };
}

// ---- triggers -----------------------------------------------------------------------------------
const normText = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
function keywordMatches(config = {}, text) {
  const t = normText(text);
  if (!t) return false;
  return (config.keywords || []).map(normText).filter(Boolean).some((k) => (config.match === 'exact' ? t === k : ` ${t} `.includes(` ${k} `)));
}
function hoursOpen(hours) {
  return require('../connect-webchat').isOnline(hours && hours.enabled ? hours : { enabled: false });
}
/** @param {{triggerType, triggerConfig}} flow @param {{text, isFirst, channelType, hours}} ctx */
function triggerMatches(flow, ctx) {
  const cfg = flow.triggerConfig || {};
  if ((cfg.channelTypes || []).length && !cfg.channelTypes.includes(ctx.channelType)) return false;
  switch (flow.triggerType) {
    case 'keyword': return keywordMatches(cfg, ctx.text);
    case 'first_message': return !!ctx.isFirst;
    case 'outside_hours': { const h = cfg.hours?.enabled ? cfg.hours : ctx.hours; return !!h?.enabled && !hoursOpen(h); }
    default: return false; // ad_click (C17) is not available yet
  }
}
const TRIGGER_RANK = { keyword: 0, outside_hours: 1, first_message: 2 };

// ---- io: live ---------------------------------------------------------------------------------
const STD_FIELDS = {
  contact: ['firstName', 'lastName', 'email', 'phone', 'jobTitle', 'companyName', 'city', 'fullName'],
  lead: ['companyName', 'email', 'phone', 'city', 'state', 'industry', 'website'],
  deal: ['name', 'value'],
};
const UID_OF = { contact: 'api::contact.contact', lead: 'api::lead-company.lead-company', deal: 'api::deal.deal' };

function liveIo({ orgId, conv, sessionId, trigger, hours }) {
  const targetId = (entity, st) => (entity === 'contact' ? conv.contact?.id : entity === 'lead' ? st.refs?.leadId ?? conv.contact?.leadCompany?.id ?? conv.contact?.leadCompany : st.refs?.dealId) || null;
  const apply = async (entity, field, value, st, id) => {
    const uid = UID_OF[entity];
    const row = await q(uid).findOne({ where: { id, organization: orgId } });
    if (!row) throw new Error(`${entity} not found`);
    if (field.startsWith('custom:')) {
      const data = { customFields: { [field.slice(7)]: value } };
      const err = await CF.applyCustomFields(strapi, orgId, entity, data, row);
      if (err) throw new Error(err);
      return q(uid).update({ where: { id }, data: { customFields: data.customFields } });
    }
    if (!STD_FIELDS[entity].includes(field)) throw new Error(`Field ${field} cannot be set by a flow`);
    let data;
    if (field === 'fullName') { const [first, ...rest] = String(value).trim().split(/\s+/); data = { firstName: first, lastName: rest.join(' ') || '-' }; }
    else if (field === 'email') data = { email: normalizeEmail(value) || String(value) };
    else if (field === 'phone') data = { phone: normalizePhone(value) || String(value) };
    else if (field === 'value') data = { value: Number(value) || 0 };
    else data = { [field]: String(value).slice(0, 255) };
    return q(uid).update({ where: { id }, data });
  };
  return {
    isOpen: () => hoursOpen(trigger?.hours?.enabled ? trigger.hours : hours),
    async send(m) {
      await I.queueOutboundMessage({ orgId, conversation: conv, userId: null, message: { type: m.type, body: m.body, interactive: m.interactive || null } });
    },
    async saveField(entity, field, value, st) {
      const id = targetId(entity, st);
      if (!id) { (st.pending = st.pending || []).push({ entity, field, value }); return; } // flushed once the lead / deal exists
      await apply(entity, field, value, st, id);
    },
    async apiCall(req) {
      const method = ['GET', 'POST', 'PUT', 'PATCH'].includes(String(req.method).toUpperCase()) ? String(req.method).toUpperCase() : 'GET';
      await assertSafeUrl(req.url, { lookup: deps.lookup });
      let headers = { 'User-Agent': 'Webfudge-Chatbot/1', ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }) };
      if (req.headers) { try { Object.assign(headers, typeof req.headers === 'string' ? JSON.parse(req.headers) : req.headers); } catch { throw Object.assign(new Error('Headers must be a JSON object'), { code: 'INVALID_CONFIG' }); } }
      const res = await deps.fetch(req.url, { method, headers, body: method === 'GET' ? undefined : req.body, redirect: 'manual', signal: AbortSignal.timeout(deps.apiTimeoutMs) });
      if (res.status >= 300) throw Object.assign(new Error(`API responded ${res.status}`), { code: `HTTP_${res.status}` });
      let json = null;
      try { json = JSON.parse((await res.text()).slice(0, 65536)); } catch { /* not json */ }
      return { status: res.status, json };
    },
    async createLeadDeal({ createDeal, dealName, dealValue }, st) {
      const access = await require('../saas-access').getOrgAccess(strapi, orgId);
      if ((access?.crm?.access || 'none') !== 'full') return {};
      const contact = await q(UID_OF.contact).findOne({ where: { id: conv.contact.id, organization: orgId } });
      const v = st.variables;
      const { ingestLead } = require('../lead-ingest');
      const r = await ingestLead(strapi, {
        orgId, source: 'CONNECT_CHATBOT', sourceLabel: 'Chatbot', sourceKey: 'connect_flow', externalId: `flow-session:${sessionId}`,
        lead: { fullName: [contact.firstName, contact.lastName].filter((x) => x && x !== '-').join(' ') || v.name, email: v.email || contact.email, phone: contact.phone, companyName: v.company || contact.companyName },
        sourceDetails: { via: 'connect_flow', conversationId: conv.id },
      });
      const leadId = r.leadCompanyId;
      if (leadId && !contact.leadCompany) await q(UID_OF.contact).update({ where: { id: contact.id }, data: { leadCompany: leadId } });
      const out = { leadId };
      if (createDeal && leadId) {
        let deal = await q(UID_OF.deal).findOne({ where: { organization: orgId, leadCompany: leadId, name: dealName, stage: { $notIn: ['won', 'lost'] } } });
        if (!deal) deal = await q(UID_OF.deal).create({ data: { name: dealName, value: dealValue || 0, stage: 'discovery', leadCompany: leadId, contact: contact.id, organization: orgId } });
        out.dealId = deal.id;
      }
      st.refs = { ...st.refs, ...out };
      for (const p of st.pending || []) { const id = targetId(p.entity, st); if (id) await apply(p.entity, p.field, p.value, st, id).catch(() => {}); }
      st.pending = [];
      return out;
    },
    async assign({ userId, reason }) {
      let assignee = null;
      if (userId) {
        const m = await q('api::organization-user.organization-user').findOne({ where: { organization: orgId, user: userId, isActive: true } });
        assignee = m ? userId : null;
      }
      if (!assignee) { // least-loaded active member
        const members = await X.activeMemberIds(orgId);
        let best = null;
        for (const id of members) {
          const n = await q(I.UID.conversation).count({ where: { organization: orgId, assignee: id, status: { $in: ['open', 'pending'] } } });
          if (!best || n < best.n) best = { id, n };
        }
        assignee = best?.id || null;
      }
      const tags = Array.isArray(conv.tags) ? conv.tags : [];
      await q(I.UID.conversation).update({ where: { id: conv.id }, data: { ...(assignee ? { assignee } : {}), tags: tags.includes('bot-handoff') ? tags : [...tags, 'bot-handoff'] } });
      await setAutomation(conv.id, { handler: 'human', flowId: conv._flowId ?? null, reason, at: new Date().toISOString() });
    },
    aiTakeOver: ({ goal }) => require('../connect-ai/agent').takeOver(orgId, conv.id, { goal, by: 'flow' }),
    async delay() { return false; },
  };
}

// ---- io: dry run (no database writes, no network) -----------------------------------------------
function dryIo({ transcript, simulate = {}, mocks = {} }) {
  return {
    isOpen: () => simulate.open !== false,
    async send(m) { transcript.push({ from: 'bot', type: m.type, body: m.body, interactive: m.interactive || null }); },
    async saveField(entity, field, value) { transcript.push({ from: 'system', note: `Would save "${value}" to ${entity} ${field}` }); },
    async apiCall(req) {
      await assertSafeUrl(req.url, { lookup: deps.lookup });
      transcript.push({ from: 'system', note: `Would call ${req.method || 'GET'} ${req.url} (mock response used)` });
      return { status: 200, json: mocks.api ?? { ok: true } };
    },
    async createLeadDeal({ createDeal, dealName }) { transcript.push({ from: 'system', note: `Would create a lead${createDeal ? ` and deal "${dealName}"` : ''}` }); return { leadId: 'dry', ...(createDeal ? { dealId: 'dry' } : {}) }; },
    async assign({ reason }) { transcript.push({ from: 'system', note: reason === 'ai_unavailable' ? 'Nexa is not set up yet, so a person would take over here.' : 'A person would take over here.' }); },
    async aiTakeOver() { transcript.push({ from: 'system', note: 'Nexa would carry on the chat from here.' }); return { ok: true }; },
    async delay(secs) { transcript.push({ from: 'system', note: `Delay of ${secs}s skipped in test` }); return true; },
  };
}

/** Test chat: runs a draft graph for a simulated visitor. State is returned to the caller; nothing is stored. */
async function dryRun({ graph, state = null, input = null, simulate = {}, mocks = {} }) {
  const problems = core.validateGraph(graph);
  if (problems.length) return { problems };
  const transcript = [];
  const st = state && typeof state === 'object' ? { ...core.newState(), ...state } : core.newState({ contact: { firstName: simulate.contactName || 'Test', ...(simulate.contact || {}) } });
  const res = await core.advance({ graph, state: st, io: dryIo({ transcript, simulate, mocks }), input });
  return { state: res.state, transcript, log: res.log, status: res.state.status, problems: [] };
}

// ---- sessions -----------------------------------------------------------------------------------
async function publishedVersion(orgId, flowId, version) {
  return q(UID.version).findOne({ where: { organization: orgId, flow: flowId, version } });
}
const endStatuses = ['completed', 'handoff', 'stopped', 'expired', 'error'];

async function persist(session, res, conv, orgId, note = {}) {
  const st = res.state;
  const now = new Date();
  const data = {
    state: st, status: st.status, lastActivityAt: now,
    resumeAt: st.status === 'waiting_delay' ? new Date(now.getTime() + (st.resumeInSeconds || 60) * 1000) : null,
    ...(endStatuses.includes(st.status) ? { endedAt: now, endedReason: st.endedReason || note.reason || null } : {}),
  };
  await q(UID.session).update({ where: { id: session.id }, data });
  const rows = res.log.slice(0, 60);
  for (const l of rows) await q(UID.step).create({ data: { organization: orgId, session: session.id, nodeId: l.nodeId, nodeType: l.nodeType, event: l.event || 'step', data: l } });
  if (st.status === 'handoff') return; // assign() / aiTakeOver() already set the new handler
  if (endStatuses.includes(st.status)) await clearIfOurs(conv.id, session.id);
}
async function clearIfOurs(convId, sessionId) {
  const c = await q(I.UID.conversation).findOne({ where: { id: convId } });
  if (c?.metadata?.automation?.handler === 'flow' && c.metadata.automation.sessionId === sessionId) await setAutomation(convId, null);
}
async function endSession(session, conv, status, reason) {
  await q(UID.session).update({ where: { id: session.id }, data: { status, endedReason: reason, endedAt: new Date() } });
  await clearIfOurs(conv.id, session.id);
}

async function runLive({ orgId, conv, session, graph, input, trigger, hours }) {
  const io = liveIo({ orgId, conv: { ...conv, _flowId: session.flow?.id ?? session.flow }, sessionId: session.id, trigger, hours });
  const state = session.state && Object.keys(session.state).length ? session.state : core.newState();
  let res;
  try {
    res = await core.advance({ graph, state, io, input });
  } catch (e) {
    if (e?.code === 'CONSENT_BLOCKED' || e?.status === 403) { res = { state: { ...state, status: 'stopped', endedReason: 'consent_blocked' }, log: [{ event: 'consent_blocked' }] }; }
    else { strapi.log.error(`[connect-flows] session ${session.id} failed: ${e?.stack || e}`); res = { state: { ...state, status: 'error', endedReason: 'error' }, log: [{ event: 'error', error: String(e.message || e).slice(0, 200) }] }; }
  }
  await persist(session, res, conv, orgId);
  return res.state.status;
}

/** Entry point for every inbound message (C2 ingest calls this). Idempotent per message via the session state. */
async function handleInbound({ orgId, conversationId, message }) {
  if (!orgId || !conversationId || message?.direction !== 'inbound') return { skipped: 'not_inbound' };
  return X.withLock(`flow:${orgId}:${conversationId}`, async () => {
    const conv = await I.loadConversation(orgId, conversationId);
    if (!conv) return { skipped: 'no_conversation' };
    const handler = handlerOf(conv);
    let session = await q(UID.session).findOne({ where: { organization: orgId, conversation: conversationId, status: { $in: LIVE } }, populate: { flow: true }, orderBy: { id: 'desc' } });
    if (session && handler !== 'flow') { await endSession(session, conv, 'stopped', handler ? `taken_over_by_${handler}` : 'handler_cleared'); return { skipped: `handler_${handler || 'cleared'}` }; }
    if (!session && handler && handler !== 'flow') return { skipped: `handler_${handler}` };

    const text = message.body || '';
    const payload = message.interactive?.reply?.id || null;
    if (session) {
      const flow = session.flow;
      const ver = await publishedVersion(orgId, flow.id, session.version);
      const timeout = (ver?.settings?.timeoutMinutes || DEFAULT_TIMEOUT_MIN()) * 60000;
      if (!ver || Date.now() - new Date(session.lastActivityAt || session.createdAt).getTime() > timeout) {
        await endSession(session, conv, 'expired', 'timeout');
        session = null; // fall through: this message may start a new flow
      } else {
        const n = core.lc(text);
        if (core.GLOBAL_STOP.has(n)) { await endSession(session, conv, 'stopped', 'visitor_stop'); return { ended: 'stop' }; }
        if (core.GLOBAL_MENU.has(n)) {
          const fresh = { ...core.newState(session.state?.variables), refs: session.state?.refs || {} };
          await q(UID.session).update({ where: { id: session.id }, data: { state: fresh, status: 'active' } });
          session = { ...session, state: fresh };
          return { status: await runLive({ orgId, conv, session, graph: ver.graph, input: null, trigger: ver.triggerConfig, hours: conv.channel?.config?.hours }), restarted: true };
        }
        if (session.status === 'waiting_delay') return { skipped: 'waiting_delay' };
        await setAutomation(conv.id, { handler: 'flow', flowId: flow.id, sessionId: session.id });
        return { status: await runLive({ orgId, conv, session, graph: ver.graph, input: { text, payload }, trigger: ver.triggerConfig, hours: conv.channel?.config?.hours }) };
      }
    }

    // no live session: does an active flow's trigger match?
    const flows = await q(UID.flow).findMany({ where: { organization: orgId, status: 'active' }, orderBy: { id: 'asc' } });
    if (!flows.length) return { skipped: 'no_flows' };
    const inboundCount = await q(I.UID.message).count({ where: { organization: orgId, conversation: conversationId, direction: 'inbound' } });
    const ctx = { text, isFirst: inboundCount <= 1, channelType: conv.channel?.type, hours: conv.channel?.config?.hours };
    const hit = flows.filter((f) => triggerMatches(f, ctx)).sort((a, b) => (TRIGGER_RANK[a.triggerType] - TRIGGER_RANK[b.triggerType]) || a.id - b.id)[0];
    if (!hit) return { skipped: 'no_trigger' };
    const ver = await publishedVersion(orgId, hit.id, hit.publishedVersion);
    if (!ver) return { skipped: 'no_version' };
    const contact = conv.contact || {};
    const state = core.newState({ contact: { firstName: contact.firstName, lastName: contact.lastName, email: contact.email, phone: contact.phone, companyName: contact.companyName } });
    session = await q(UID.session).create({ data: { organization: orgId, flow: hit.id, version: ver.version, conversation: conversationId, contact: contact.id || null, status: 'active', state, lastActivityAt: new Date() }, populate: { flow: true } });
    await setAutomation(conv.id, { handler: 'flow', flowId: hit.id, sessionId: session.id });
    // a keyword trigger's own message is not an answer; a first message is handled the same way
    return { started: hit.id, status: await runLive({ orgId, conv, session: { ...session, flow: hit }, graph: ver.graph, input: null, trigger: ver.triggerConfig, hours: conv.channel?.config?.hours }) };
  });
}

// background work is tracked so tests (and shutdown) can wait for it
const inflight = new Set();
function schedule(args) {
  const p = handleInbound(args).catch((e) => strapi.log.warn(`[connect-flows] ${e?.message || e}`));
  inflight.add(p);
  p.finally(() => inflight.delete(p));
  return p;
}
const settle = () => Promise.all([...inflight]);

/** Cron tick: resume sessions whose delay is over, expire stale ones. */
async function processDue({ now = new Date(), limit = 100 } = {}) {
  let resumed = 0;
  const due = await q(UID.session).findMany({ where: { status: 'waiting_delay', resumeAt: { $lte: now.toISOString() } }, populate: { flow: true, organization: true }, limit });
  for (const s of due) {
    const orgId = s.organization?.id;
    await X.withLock(`flow:${orgId}:${s.conversation?.id ?? ''}`, async () => {
      const full = await q(UID.session).findOne({ where: { id: s.id }, populate: { flow: true, conversation: true } });
      if (!full || full.status !== 'waiting_delay') return;
      const conv = await I.loadConversation(orgId, full.conversation.id);
      const ver = await publishedVersion(orgId, full.flow.id, full.version);
      if (!conv || !ver || handlerOf(conv) !== 'flow') { await endSession(full, conv || { id: full.conversation.id }, 'stopped', 'handler_cleared'); return; }
      await runLive({ orgId, conv, session: full, graph: ver.graph, input: null, trigger: ver.triggerConfig, hours: conv.channel?.config?.hours });
      resumed += 1;
    }).catch((e) => strapi.log.warn(`[connect-flows] resume ${s.id}: ${e?.message || e}`));
  }
  const cutoff = new Date(now.getTime() - DEFAULT_TIMEOUT_MIN() * 60000).toISOString();
  const stale = await q(UID.session).findMany({ where: { status: { $in: ['active', 'waiting_input'] }, lastActivityAt: { $lt: cutoff } }, populate: { conversation: true }, limit });
  for (const s of stale) await endSession(s, { id: s.conversation?.id }, 'expired', 'timeout').catch(() => {});
  return { resumed, expired: stale.length };
}

// ---- admin service ------------------------------------------------------------------------------
const clean = (f) => ({ id: f.id, name: f.name, description: f.description || '', status: f.status, triggerType: f.triggerType, triggerConfig: f.triggerConfig || {}, settings: f.settings || {}, publishedVersion: f.publishedVersion || 0, publishedAt: f.publishedAt || null, updatedAt: f.updatedAt });
const own = async (orgId, id) => { const f = await q(UID.flow).findOne({ where: { id, organization: orgId } }); if (!f) throw flowErr(404, 'Flow not found'); return f; };
const trigOf = (f) => ({ type: f.triggerType, config: f.triggerConfig || {} });

async function stats(orgId, flowId) {
  const out = {};
  for (const s of ['active', 'waiting_input', 'waiting_delay', 'completed', 'handoff', 'stopped', 'expired', 'error']) out[s] = await q(UID.session).count({ where: { organization: orgId, flow: flowId, status: s } });
  out.total = Object.values(out).reduce((a, b) => a + b, 0);
  out.running = out.active + out.waiting_input + out.waiting_delay;
  return out;
}

async function list(orgId) {
  const rows = await q(UID.flow).findMany({ where: { organization: orgId }, orderBy: { id: 'desc' } });
  const flows = [];
  for (const f of rows) flows.push({ ...clean(f), sessions: await stats(orgId, f.id) });
  const { tier, limit } = await flowLimit(orgId);
  return { flows, plan: { tier, limit, used: rows.filter((f) => f.status === 'active').length } };
}
async function create(orgId, b = {}) {
  let tpl = null;
  if (b.template) { tpl = require('./templates').byKey(b.template); if (!tpl) throw flowErr(400, 'Unknown template'); }
  const name = core.str(b.name || tpl?.name, 80);
  if (!name) throw flowErr(400, 'name is required');
  const trig = tpl?.trigger || { type: TRIGGER_OK(b.triggerType) ? b.triggerType : 'keyword', config: b.triggerConfig || {} };
  const graph = tpl?.graph ? JSON.parse(JSON.stringify(tpl.graph)) : b.draftGraph || { nodes: [{ id: 'start', type: 'start', position: { x: 0, y: 0 }, config: {} }], edges: [] };
  const f = await q(UID.flow).create({ data: { organization: orgId, name, description: core.str(b.description || tpl?.description, 300), status: 'draft', triggerType: trig.type, triggerConfig: trig.config, draftGraph: graph, settings: {}, publishedVersion: 0 } });
  return { ...clean(f), draftGraph: f.draftGraph };
}
const TRIGGER_OK = (t) => core.TRIGGER_TYPES.includes(t);
async function get(orgId, id) { const f = await own(orgId, id); return { ...clean(f), draftGraph: f.draftGraph, sessions: await stats(orgId, f.id), problems: core.validateGraph(f.draftGraph, { trigger: trigOf(f) }) }; }
async function update(orgId, id, b = {}) {
  const f = await own(orgId, id);
  const data = {};
  if (b.name !== undefined) data.name = core.str(b.name, 80) || f.name;
  if (b.description !== undefined) data.description = core.str(b.description, 300);
  if (b.triggerType !== undefined) { if (!TRIGGER_OK(b.triggerType)) throw flowErr(400, 'Unknown trigger'); data.triggerType = b.triggerType; }
  if (b.triggerConfig !== undefined) data.triggerConfig = b.triggerConfig && typeof b.triggerConfig === 'object' ? b.triggerConfig : {};
  if (b.settings !== undefined) data.settings = b.settings && typeof b.settings === 'object' ? b.settings : {};
  if (b.draftGraph !== undefined) {
    if (!b.draftGraph || !Array.isArray(b.draftGraph.nodes) || !Array.isArray(b.draftGraph.edges)) throw flowErr(400, 'draftGraph must have nodes and edges');
    if (JSON.stringify(b.draftGraph).length > 400000) throw flowErr(413, 'Flow is too large');
    data.draftGraph = b.draftGraph;
  }
  await q(UID.flow).update({ where: { id: f.id }, data });
  return get(orgId, f.id);
}
async function publish(orgId, id) {
  const f = await own(orgId, id);
  const problems = core.validateGraph(f.draftGraph, { trigger: trigOf(f) });
  if (problems.length) throw Object.assign(flowErr(422, 'Fix the flow before publishing'), { problems });
  if (f.status !== 'active') {
    const { limit, tier } = await flowLimit(orgId);
    const used = await q(UID.flow).count({ where: { organization: orgId, status: 'active' } });
    if (used >= limit) throw Object.assign(flowErr(402, `Your ${tier} plan allows ${limit} active flow(s). Pause one or upgrade.`), { code: 'FLOW_LIMIT', limit });
  }
  const version = (f.publishedVersion || 0) + 1;
  await q(UID.version).create({ data: { organization: orgId, flow: f.id, version, graph: f.draftGraph, triggerType: f.triggerType, triggerConfig: f.triggerConfig || {}, settings: f.settings || {} } });
  await q(UID.flow).update({ where: { id: f.id }, data: { status: 'active', publishedVersion: version, publishedAt: new Date() } });
  return get(orgId, f.id);
}
async function unpublish(orgId, id) {
  const f = await own(orgId, id);
  await q(UID.flow).update({ where: { id: f.id }, data: { status: 'paused' } });
  const live = await q(UID.session).findMany({ where: { organization: orgId, flow: f.id, status: { $in: LIVE } }, populate: { conversation: true }, limit: 500 });
  for (const s of live) await endSession(s, { id: s.conversation?.id }, 'stopped', 'unpublished').catch(() => {});
  return get(orgId, f.id);
}
async function remove(orgId, id) {
  const f = await own(orgId, id);
  await unpublish(orgId, f.id);
  for (const uid of [UID.step]) { const sessions = await q(UID.session).findMany({ where: { organization: orgId, flow: f.id }, limit: 5000 }); for (const s of sessions) await q(uid).deleteMany({ where: { organization: orgId, session: s.id } }); }
  await q(UID.session).deleteMany({ where: { organization: orgId, flow: f.id } });
  await q(UID.version).deleteMany({ where: { organization: orgId, flow: f.id } });
  await q(UID.flow).delete({ where: { id: f.id } });
  return { ok: true };
}
async function sessionsOf(orgId, id, { limit = 50 } = {}) {
  const f = await own(orgId, id);
  const rows = await q(UID.session).findMany({ where: { organization: orgId, flow: f.id }, orderBy: { id: 'desc' }, limit: Math.min(Number(limit) || 50, 200), populate: { contact: true } });
  return rows.map((s) => ({ id: s.id, status: s.status, version: s.version, endedReason: s.endedReason, conversationId: s.conversation?.id ?? null, contact: s.contact ? { id: s.contact.id, firstName: s.contact.firstName, lastName: s.contact.lastName } : null, variables: Object.fromEntries(Object.entries(s.state?.variables || {}).filter(([k]) => k !== 'contact')), createdAt: s.createdAt, lastActivityAt: s.lastActivityAt }));
}
async function fieldCatalog(orgId) {
  const std = { contact: STD_FIELDS.contact, lead: STD_FIELDS.lead, deal: STD_FIELDS.deal };
  const custom = {};
  for (const e of ['contact', 'lead', 'deal']) custom[e] = (await CF.listFields(strapi, orgId, e)).map((d) => ({ key: d.key, label: d.label, type: d.type }));
  return { standard: std, custom };
}

module.exports = {
  UID, deps, FLOW_LIMITS, handleInbound, schedule, settle, processDue, dryRun, triggerMatches, keywordMatches, handlerOf, setAutomation, flowLimit,
  list, create, get, update, publish, unpublish, remove, sessionsOf, fieldCatalog, stats,
};
