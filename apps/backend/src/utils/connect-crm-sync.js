'use strict';

/**
 * Connect C9 (SaaS only): "Inbox is the CRM". Chat-to-lead/deal, timeline logging, auto-create, score refresh.
 * Leads always go through G7 `ingestLead` (G4 dedupe + G5 assignment). Nothing here calls a messaging provider.
 * The link lives in conversation.metadata.crm = { leadCompanyId, dealId, autoTried, logged: { leadId, upTo } }.
 * Every query carries the organization id.
 */
const I = require('./connect-inbox');
const X = require('./connect-inbox-ext');

const UID = {
  setting: 'api::crm-org-setting.crm-org-setting',
  activity: 'api::crm-activity.crm-activity',
  lead: 'api::lead-company.lead-company',
  deal: 'api::deal.deal',
  contact: 'api::contact.contact',
  pipeline: 'api::crm-pipeline.crm-pipeline',
  message: I.UID.message,
  conversation: I.UID.conversation,
};
const SETTING_KEY = 'connect_crm_sync';
const DEFAULTS = {
  autoCreate: { webchat: true, whatsapp: false, sms: false, email: false, instagram: false, messenger: false },
  timelineLogging: true,
  defaultPipelineId: null,
  defaultStageKey: null,
};
const SOURCE = { webchat: 'WEBSITE_CHAT', whatsapp: 'WHATSAPP' };
const LABEL = { webchat: 'Website chat', whatsapp: 'WhatsApp' };
const q = (uid) => strapi.db.query(uid);
const fail = (status, message) => Object.assign(new Error(message), { status });
const idOf = (v) => (v && typeof v === 'object' ? v.id : v) ?? null;
const lockKey = (orgId, convId) => `crmsync:${orgId}:${convId}`;

// ---- settings --------------------------------------------------------------------------------
async function getSettings(orgId) {
  const row = await q(UID.setting).findOne({ where: { organization: orgId, key: SETTING_KEY } });
  const v = row?.value && typeof row.value === 'object' ? row.value : {};
  return { ...DEFAULTS, ...v, autoCreate: { ...DEFAULTS.autoCreate, ...(v.autoCreate || {}) } };
}

async function saveSettings(orgId, patch = {}) {
  const cur = await getSettings(orgId);
  const next = { ...cur, autoCreate: { ...cur.autoCreate } };
  if (patch.autoCreate && typeof patch.autoCreate === 'object') {
    for (const k of Object.keys(DEFAULTS.autoCreate)) if (patch.autoCreate[k] !== undefined) next.autoCreate[k] = Boolean(patch.autoCreate[k]);
  }
  if (patch.timelineLogging !== undefined) next.timelineLogging = Boolean(patch.timelineLogging);
  if (patch.defaultPipelineId !== undefined) {
    const pid = Number(patch.defaultPipelineId) || null;
    if (pid && !(await q(UID.pipeline).findOne({ where: { id: pid, organization: orgId } }))) throw fail(400, 'Pipeline not found');
    next.defaultPipelineId = pid;
    if (!pid) next.defaultStageKey = null;
  }
  if (patch.defaultStageKey !== undefined) next.defaultStageKey = patch.defaultStageKey ? String(patch.defaultStageKey).slice(0, 80) : null;
  const row = await q(UID.setting).findOne({ where: { organization: orgId, key: SETTING_KEY } });
  if (row) await q(UID.setting).update({ where: { id: row.id }, data: { value: next } });
  else await q(UID.setting).create({ data: { key: SETTING_KEY, value: next, organization: orgId } });
  return next;
}

// ---- link state ------------------------------------------------------------------------------
async function setCrm(orgId, convId, patch) {
  const row = await q(UID.conversation).findOne({ where: { id: convId, organization: orgId } });
  const metadata = { ...(row?.metadata || {}) };
  metadata.crm = { ...(metadata.crm || {}), ...patch };
  await q(UID.conversation).update({ where: { id: convId }, data: { metadata } });
  return metadata.crm;
}

/** The Grow lead this conversation belongs to: explicit link, web chat capture, or the contact's lead. */
async function linkedLeadId(orgId, conv) {
  let id = conv.metadata?.crm?.leadCompanyId || conv.metadata?.webchat?.leadCompanyId || null;
  if (!id && conv.contact) {
    const c = await q(UID.contact).findOne({ where: { id: idOf(conv.contact), organization: orgId }, populate: { leadCompany: true } });
    id = c?.leadCompany?.id || null;
  }
  if (!id) return null;
  return (await q(UID.lead).findOne({ where: { id, organization: orgId }, select: ['id'] })) ? id : null;
}

async function linkState(orgId, conv) {
  const leadCompanyId = await linkedLeadId(orgId, conv);
  const dealId = conv.metadata?.crm?.dealId || null;
  const deal = dealId ? await q(UID.deal).findOne({ where: { id: dealId, organization: orgId } }) : null;
  const lead = leadCompanyId ? await q(UID.lead).findOne({ where: { id: leadCompanyId, organization: orgId } }) : null;
  return {
    lead: lead ? { id: lead.id, companyName: lead.companyName, status: lead.status, source: lead.source } : null,
    deal: deal ? { id: deal.id, name: deal.name, stage: deal.stage } : null,
  };
}

function emit(event, orgId, eventId, payload) {
  try {
    require('./workflows').emit(strapi, event, { orgId, eventId, payload });
  } catch (e) {
    strapi.log.warn(`[connect-crm] emit ${event} failed: ${e?.message || e}`);
  }
}

/** Persist the lead link (idempotent) and announce `lead.linked` the first time. Caller holds the lock. */
async function adopt(orgId, conv, leadId, { source = 'manual' } = {}) {
  const crm = conv.metadata?.crm || {};
  if (crm.leadCompanyId === leadId) return false;
  await setCrm(orgId, conv.id, { leadCompanyId: leadId, logged: null });
  await require('./connect-ctwa').applyToLead(orgId, conv, leadId); // C17: CTWA ad -> lead attribution (G24 / G21)
  if (conv.contact) {
    const c = await q(UID.contact).findOne({ where: { id: idOf(conv.contact), organization: orgId }, populate: { leadCompany: true } });
    if (c && !c.leadCompany) await q(UID.contact).update({ where: { id: c.id }, data: { leadCompany: leadId } });
  }
  const lead = await q(UID.lead).findOne({ where: { id: leadId, organization: orgId } });
  emit('lead.linked', orgId, `lead.linked:${conv.id}:${leadId}`, {
    lead: { id: leadId, companyName: lead?.companyName, status: lead?.status, source: lead?.source, assignedTo: idOf(lead?.assignedTo) },
    conversation: { id: conv.id, channel: conv.channel?.type },
    via: source,
  });
  return true;
}

// ---- lead / deal / link actions ----------------------------------------------------------------
const ctxName = (c) => [c?.firstName, c?.lastName].filter((x) => x && x !== '-').join(' ').trim();

async function recentNote(orgId, convId, n = 6) {
  const rows = await q(UID.message).findMany({ where: { conversation: convId, organization: orgId }, orderBy: { id: 'desc' }, limit: n });
  return rows.reverse().map((m) => `${m.direction === 'inbound' ? 'Customer' : 'Agent'}: ${I.serializeMessage(m).body || `[${m.type}]`}`).join('\n').slice(0, 3500);
}

async function contactOf(orgId, conv) {
  return conv.contact ? q(UID.contact).findOne({ where: { id: idOf(conv.contact), organization: orgId } }) : null;
}

async function ensureLead(orgId, conv, { userId = null } = {}) {
  const existing = await linkedLeadId(orgId, conv);
  if (existing) {
    const adopted = await adopt(orgId, conv, existing);
    return { status: 'linked', created: false, leadCompanyId: existing, adopted };
  }
  const contact = await contactOf(orgId, conv);
  const type = conv.channel?.type || 'chat';
  const wc = conv.metadata?.webchat || {};
  const { ingestLead } = require('./lead-ingest');
  let r;
  try {
    r = await ingestLead(strapi, {
      orgId, source: SOURCE[type] || String(type).toUpperCase(), sourceLabel: LABEL[type] || type, sourceKey: `connect-${type}`,
      lead: { fullName: ctxName(contact) || undefined, email: contact?.email || undefined, phone: contact?.phone || undefined, message: await recentNote(orgId, conv.id) },
      sourceDetails: { via: 'connect-inbox', channelId: conv.channel?.id, conversationId: conv.id, ...(wc.utm || {}) },
    });
  } catch (e) {
    if (e?.code === 'NO_CONTACT_INFO') throw fail(400, 'This contact has no email or phone yet, so a lead cannot be created. Link an existing record instead.');
    throw e;
  }
  const adopted = await adopt(orgId, conv, r.leadCompanyId, { source: userId ? 'manual' : 'auto' });
  return { status: r.status === 'created' ? 'created' : 'matched', created: r.status === 'created', leadCompanyId: r.leadCompanyId, adopted };
}

async function loadOwned(orgId, convId) {
  const conv = await I.loadConversation(orgId, convId);
  if (!conv) throw fail(404, 'Conversation not found');
  return conv;
}

/** One click: create the lead for this chat, or link the one G4 finds. A second click only links. */
async function createLead({ orgId, conversationId, userId }) {
  return X.withLock(lockKey(orgId, conversationId), async () => {
    const conv = await loadOwned(orgId, conversationId);
    const res = await ensureLead(orgId, conv, { userId });
    await logTimelineLocked(orgId, conv.id);
    return { ...res, ...(await linkState(orgId, await loadOwned(orgId, conversationId))) };
  });
}

async function createDeal({ orgId, conversationId, userId }) {
  return X.withLock(lockKey(orgId, conversationId), async () => {
    const conv = await loadOwned(orgId, conversationId);
    const lead = await ensureLead(orgId, conv, { userId });
    const crm = (await loadOwned(orgId, conversationId)).metadata?.crm || {};
    let deal = crm.dealId ? await q(UID.deal).findOne({ where: { id: crm.dealId, organization: orgId } }) : null;
    let created = false;
    if (!deal) {
      const contact = await contactOf(orgId, conv);
      if (contact) {
        const open = await q(UID.deal).findMany({ where: { organization: orgId, contact: contact.id }, orderBy: { id: 'desc' }, limit: 10 });
        deal = open.find((d) => !['won', 'lost'].includes(d.stage)) || null;
      }
    }
    if (!deal) {
      const s = await getSettings(orgId);
      const contact = await contactOf(orgId, conv);
      const type = conv.channel?.type || 'chat';
      const wc = conv.metadata?.webchat || {};
      const pipelineOk = s.defaultPipelineId && (await q(UID.pipeline).findOne({ where: { id: s.defaultPipelineId, organization: orgId } }));
      const leadRow = await q(UID.lead).findOne({ where: { id: lead.leadCompanyId, organization: orgId } });
      deal = await strapi.entityService.create(UID.deal, {
        data: {
          organization: orgId,
          name: `${ctxName(contact) || contact?.phone || contact?.email || 'Chat'} – ${LABEL[type] || type} enquiry`.slice(0, 255),
          stage: 'discovery', source: SOURCE[type] || String(type).toUpperCase(),
          ...(pipelineOk ? { pipeline: s.defaultPipelineId, ...(s.defaultStageKey ? { pipelineStageKey: s.defaultStageKey } : {}) } : {}),
          leadCompany: lead.leadCompanyId, ...(contact ? { contact: contact.id } : {}),
          assignedTo: idOf(conv.assignee) || idOf(leadRow?.assignedTo) || userId || undefined,
          notes: await recentNote(orgId, conv.id),
          customFields: { connect: { conversationId: conv.id, ...(wc.utm ? { utm: wc.utm } : {}), ...(conv.metadata?.ctwa ? { ctwa: { adId: conv.metadata.ctwa.adId, campaignName: conv.metadata.ctwa.campaignName || null } } : {}) } },
        },
      });
      created = true;
    }
    await setCrm(orgId, conv.id, { dealId: deal.id });
    return { status: created ? 'created' : 'linked', created, dealId: deal.id, ...(await linkState(orgId, await loadOwned(orgId, conversationId))) };
  });
}

/** Link to an existing Grow lead, contact or deal (all org checked). */
async function linkRecord({ orgId, conversationId, userId, leadCompanyId, contactId, dealId }) {
  return X.withLock(lockKey(orgId, conversationId), async () => {
    const conv = await loadOwned(orgId, conversationId);
    let leadId = Number(leadCompanyId) || null;
    let dId = Number(dealId) || null;
    if (dId) {
      const d = await q(UID.deal).findOne({ where: { id: dId, organization: orgId }, populate: { leadCompany: true } });
      if (!d) throw fail(404, 'Deal not found');
      leadId = leadId || d.leadCompany?.id || null;
    }
    if (!leadId && Number(contactId)) {
      const c = await q(UID.contact).findOne({ where: { id: Number(contactId), organization: orgId }, populate: { leadCompany: true } });
      if (!c) throw fail(404, 'Contact not found');
      leadId = c.leadCompany?.id || null;
      if (!leadId && !dId) throw fail(400, 'That contact is not attached to a lead');
    }
    if (leadId && !(await q(UID.lead).findOne({ where: { id: leadId, organization: orgId }, select: ['id'] }))) throw fail(404, 'Lead not found');
    if (!leadId && !dId) throw fail(400, 'Pick a lead, contact or deal to link');
    if (leadId) {
      const cur = conv.metadata?.crm?.leadCompanyId;
      const base = cur && cur !== leadId ? { ...conv, metadata: { ...conv.metadata, crm: { ...conv.metadata.crm, leadCompanyId: null } } } : conv; // relink: adopt() announces + backfills
      await adopt(orgId, base, leadId, { source: 'manual' });
    }
    if (dId) await setCrm(orgId, conv.id, { dealId: dId });
    await logTimelineLocked(orgId, conv.id);
    return { status: 'linked', ...(await linkState(orgId, await loadOwned(orgId, conversationId))) };
  });
}

async function search({ orgId, term, access = { leads: true, deals: true, contacts: true } }) {
  const t = String(term || '').trim().slice(0, 80);
  if (t.length < 2) return { leads: [], contacts: [], deals: [] };
  const like = (f) => ({ [f]: { $containsi: t } });
  const out = { leads: [], contacts: [], deals: [] };
  if (access.leads) out.leads = (await q(UID.lead).findMany({ where: { organization: orgId, $or: [like('companyName'), like('email'), like('phone')] }, limit: 6 })).map((l) => ({ id: l.id, name: l.companyName, email: l.email, phone: l.phone, status: l.status }));
  if (access.contacts) out.contacts = (await q(UID.contact).findMany({ where: { organization: orgId, $or: [like('firstName'), like('lastName'), like('email'), like('phone')] }, populate: { leadCompany: true }, limit: 6 })).map((c) => ({ id: c.id, name: ctxName(c), email: c.email, phone: c.phone, leadCompanyId: c.leadCompany?.id || null }));
  if (access.deals) out.deals = (await q(UID.deal).findMany({ where: { organization: orgId, ...like('name') }, limit: 6 })).map((d) => ({ id: d.id, name: d.name, stage: d.stage }));
  return out;
}

// ---- timeline --------------------------------------------------------------------------------
const mediaRef = (m) => (m.media ? { type: m.type, ref: m.media.id || m.media.url || null, name: m.media.filename || m.media.name || null } : undefined);
const senderOf = (m) => (m.direction === 'inbound' ? 'customer' : m.sentBy ? 'agent' : 'bot');

/** Writes one compact activity per message after the watermark. Caller holds the lock. Returns entries written. */
async function logTimelineLocked(orgId, convId) {
  const settings = await getSettings(orgId);
  if (!settings.timelineLogging) return 0;
  const conv = await I.loadConversation(orgId, convId);
  if (!conv) return 0; // deleted / erased (C20): nothing to log
  const leadId = await linkedLeadId(orgId, conv);
  if (!leadId) return 0;
  const logged = conv.metadata?.crm?.logged;
  const from = logged?.leadId === leadId ? logged.upTo : 0;
  const msgs = await q(UID.message).findMany({ where: { conversation: conv.id, organization: orgId, id: { $gt: from } }, orderBy: { id: 'asc' }, populate: { sentBy: true }, limit: 500 });
  if (!msgs.length) return 0;
  const type = conv.channel?.type || 'chat';
  for (const m of msgs) {
    const who = senderOf(m);
    const preview = String(m.body || (m.type !== 'text' ? `[${m.type}]` : '')).slice(0, 140);
    await strapi.entityService.create(UID.activity, {
      data: {
        organization: orgId, actor: who === 'agent' ? idOf(m.sentBy) : null, action: 'comment', subjectType: 'lead_company', subjectId: leadId, leadCompany: leadId,
        summary: `${m.direction === 'inbound' ? '←' : '→'} ${LABEL[type] || type}${who === 'bot' ? ' (bot)' : ''}: ${preview}`.slice(0, 255),
        meta: { connect: { messageId: m.id, conversationId: conv.id, direction: m.direction, channel: type, sender: who, preview, media: mediaRef(m), href: `/?conversation=${conv.id}` } },
      },
    });
  }
  await setCrm(orgId, conv.id, { logged: { leadId, upTo: msgs[msgs.length - 1].id } });
  return msgs.length;
}

const logTimeline = (orgId, convId) => X.withLock(lockKey(orgId, convId), () => logTimelineLocked(orgId, convId));

// ---- hooks (fire and forget from ingestion / outbound queue) ------------------------------------
const inflight = new Set();
const scoring = () => require('./lead-scoring');

async function handleMessage({ orgId, conversationId, direction }) {
  const leadId = await X.withLock(lockKey(orgId, conversationId), async () => {
    const conv = await I.loadConversation(orgId, conversationId);
    if (!conv) return null;
    let id = await linkedLeadId(orgId, conv);
    if (!id && direction === 'inbound' && !conv.metadata?.crm?.autoTried) {
      const s = await getSettings(orgId);
      if (s.autoCreate[conv.channel?.type]) {
        await setCrm(orgId, conv.id, { autoTried: true });
        try {
          id = (await ensureLead(orgId, conv)).leadCompanyId;
        } catch (e) {
          if (e.status !== 400) strapi.log.warn(`[connect-crm] auto-create failed: ${e?.message || e}`);
        }
      }
    } else if (id) {
      await adopt(orgId, conv, id, { source: 'auto' });
    }
    if (id) await require('./connect-ctwa').applyToLead(orgId, conv, id); // C17: a referral may arrive after the lead exists
    if (id) await logTimelineLocked(orgId, conv.id);
    return id;
  });
  if (leadId && direction === 'inbound') scoring().onLeadActivity(strapi, leadId, 'comment'); // G11: debounced inside
  return leadId;
}

/** Non-blocking: never delays ingestion, never throws. Tests await `idle()`. */
function afterMessage(args) {
  const p = handleMessage(args).catch((e) => strapi.log.warn(`[connect-crm] sync failed: ${e?.message || e}`));
  inflight.add(p);
  p.finally(() => inflight.delete(p));
  return p;
}
const idle = () => Promise.all([...inflight]);

module.exports = {
  DEFAULTS, getSettings, saveSettings, linkState, createLead, createDeal, linkRecord, search, logTimeline, afterMessage, idle, handleMessage,
};
