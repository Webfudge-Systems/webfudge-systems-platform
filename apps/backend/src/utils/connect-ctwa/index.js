'use strict';

/**
 * Connect C17 (SaaS only): Click-to-WhatsApp (CTWA) ads tracking.
 *
 * A person who taps a CTWA ad lands in WhatsApp and their FIRST message carries a `referral` object
 * (ad id, source url, headline, ctwa_clid). This module:
 *  - normalizes that object from the shapes we receive (Gupshup v2 callback, Meta WhatsApp Cloud /
 *    Instagram / Messenger referral) into one shape,
 *  - stores it on the conversation (metadata.ctwa) and the contact (first touch wins),
 *  - resolves ad id -> campaign through the G24 spend rows (the referral never carries a campaign),
 *  - stamps the linked Grow lead's `metaAttribution` so G24 attribution counts leads and cost per
 *    sale for CTWA ads, and so G21 (Conversions API) can send the outcome back with the ctwa_clid,
 *  - builds the per-ad report used by the Connect analytics page.
 * No network call is made here. Every query carries the organization id.
 */

const UID = {
  conversation: 'api::connect.conversation',
  contact: 'api::contact.contact',
  lead: 'api::lead-company.lead-company',
  deal: 'api::deal.deal',
  spend: 'api::crm-ad-attribution.crm-ad-spend',
};
const q = (uid) => strapi.db.query(uid);
const QUALIFIED = new Set(['QUALIFIED', 'CONVERTED', 'CLIENT']);

const s = (v, n = 300) => (v == null ? '' : String(v).trim().slice(0, n));
const div = (a, b) => (b > 0 ? Math.round((a / b) * 100) / 100 : null);
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// ---- parsing (pure) -------------------------------------------------------------------------------
/**
 * One referral object in any of the known spellings -> normalized, or null when it is not an ad referral.
 * Accepts WhatsApp Cloud style (source_id, source_url, ctwa_clid, headline, body, media_type, image_url ...),
 * camelCase (Gupshup relays), and Messenger/Instagram (`ad_id`, `ads_context_data`, `ref`).
 */
function normalizeReferral(raw, { receivedAt = new Date() } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const pick = (...keys) => {
    for (const k of keys) if (raw[k] != null && raw[k] !== '') return raw[k];
    return '';
  };
  const ctx = raw.ads_context_data && typeof raw.ads_context_data === 'object' ? raw.ads_context_data : {};
  const sourceType = s(pick('source_type', 'sourceType'), 20).toLowerCase();
  const adId = s(pick('source_id', 'sourceId', 'ad_id', 'adId'), 120);
  const ctwaClid = s(pick('ctwa_clid', 'ctwaClid'), 400);
  if (!adId && !ctwaClid) return null; // not an ad click (organic "ref" links and the like are ignored)
  if (typeof raw.source === 'string' && /^(shortlink|customer_chat_plugin|m\.me)/i.test(raw.source)) return null;
  if (sourceType && !['ad', 'post', 'ctwa', 'ads', 'paid'].includes(sourceType)) return null;
  return {
    adId,
    sourceType: sourceType === 'post' ? 'post' : 'ad',
    sourceUrl: s(pick('source_url', 'sourceUrl', 'url'), 500),
    ctwaClid,
    headline: s(pick('headline', 'ad_title') || ctx.ad_title, 200),
    body: s(pick('body'), 500),
    mediaType: s(pick('media_type', 'mediaType'), 20).toLowerCase() || null,
    mediaUrl: s(pick('image_url', 'video_url', 'mediaUrl') || ctx.photo_url || ctx.video_url, 500) || null,
    thumbnailUrl: s(pick('thumbnail_url', 'thumbnailUrl') || ctx.thumbnail_url, 500) || null,
    adName: s(pick('ad_name', 'adName'), 200),
    campaignId: s(pick('campaign_id', 'campaignId'), 120),
    campaignName: s(pick('campaign_name', 'campaignName'), 200),
    receivedAt: new Date(receivedAt).toISOString(),
  };
}

/** Gupshup v2 `message` callback: referral may sit on the payload, its inner payload or its context. */
function fromGupshup(body) {
  const p = body?.payload;
  if (!p || typeof p !== 'object') return null;
  return p.referral || p.payload?.referral || p.context?.referral || p.sender?.referral || null;
}

/** Meta webhook: WhatsApp Cloud `messages[].referral`, Messenger/Instagram `messaging[].referral` or `message.referral`. */
function fromMeta(ev) {
  if (!ev || typeof ev !== 'object') return null;
  return ev.referral || ev.message?.referral || ev.postback?.referral || null;
}

// ---- campaign resolution (G24 spend rows) ---------------------------------------------------------
async function resolveCampaign(orgId, ref) {
  if (!ref?.adId || (ref.campaignId && ref.campaignName)) return ref;
  const row = await q(UID.spend).findOne({ where: { organization: orgId, adId: ref.adId }, orderBy: { date: 'desc' } });
  if (!row) return ref;
  return {
    ...ref,
    campaignId: ref.campaignId || s(row.campaignId, 120),
    campaignName: ref.campaignName || s(row.campaignName, 200),
    adName: ref.adName || s(row.adName, 200),
  };
}

// ---- storage ---------------------------------------------------------------------------------------
const idOf = (v) => (v && typeof v === 'object' ? v.id : v) ?? null;

/**
 * Called by inbound ingestion for the message that carried the referral. First touch wins on the
 * conversation and the contact; a later, different ad is kept as `latest`. Never throws.
 * @returns the stored conversation ctwa block, or null
 */
async function capture({ orgId, conversationId, contactId, referral, sentAt }) {
  try {
    let ref = normalizeReferral(referral, { receivedAt: sentAt || new Date() });
    if (!ref) return null;
    ref = await resolveCampaign(orgId, ref);
    const conv = await q(UID.conversation).findOne({ where: { id: conversationId, organization: orgId } });
    if (!conv) return null;
    const cur = conv.metadata?.ctwa;
    let block;
    if (!cur) block = { ...ref, firstAt: ref.receivedAt, count: 1 };
    else {
      const same = cur.adId === ref.adId && cur.ctwaClid === ref.ctwaClid;
      block = { ...cur, count: (cur.count || 1) + 1, ...(same ? {} : { latest: ref }) };
      if (!block.campaignName && ref.campaignName && cur.adId === ref.adId) Object.assign(block, { campaignId: ref.campaignId, campaignName: ref.campaignName, adName: ref.adName || block.adName });
    }
    await q(UID.conversation).update({ where: { id: conv.id }, data: { metadata: { ...(conv.metadata || {}), ctwa: block } } });
    const cid = contactId ?? idOf(conv.contact);
    if (cid) {
      const contact = await q(UID.contact).findOne({ where: { id: cid, organization: orgId } });
      if (contact && !contact.ctwa) await q(UID.contact).update({ where: { id: contact.id }, data: { ctwa: { ...ref, firstAt: ref.receivedAt, conversationId: conv.id } } });
    }
    return block;
  } catch (e) {
    strapi.log.warn(`[connect-ctwa] capture failed: ${e?.message || e}`);
    return null;
  }
}

/** What to show for a conversation: the stored block, or the contact's first touch. Safe shape (no click id). */
function publicView(block) {
  if (!block) return null;
  const pick = (b) => ({ adId: b.adId || null, adName: b.adName || null, campaignId: b.campaignId || null, campaignName: b.campaignName || null, headline: b.headline || null, body: b.body || null, sourceUrl: b.sourceUrl || null, sourceType: b.sourceType || 'ad', mediaType: b.mediaType || null, thumbnailUrl: b.thumbnailUrl || null, hasClickId: Boolean(b.ctwaClid) });
  return { ...pick(block), firstAt: block.firstAt || block.receivedAt || null, count: block.count || 1, latest: block.latest ? pick(block.latest) : null };
}

// ---- lead / deal link (G24 + G21) ------------------------------------------------------------------
/**
 * Stamp the Grow lead with the ad that produced it. G24 reads `metaAttribution`; G21 reads `ctwaClid`.
 * An existing Lead Ads attribution is never overwritten. Idempotent. Never throws.
 */
async function applyToLead(orgId, conv, leadId) {
  try {
    const block = conv?.metadata?.ctwa;
    if (!block?.adId && !block?.ctwaClid) return false;
    const lead = await q(UID.lead).findOne({ where: { id: leadId, organization: orgId } });
    if (!lead) return false;
    const cur = lead.metaAttribution;
    if (cur && (cur.adId || cur.campaignId || cur.campaignName) && cur.source !== 'ctwa') return false; // Lead Ads wins
    if (cur?.source === 'ctwa' && cur.adId === block.adId && cur.ctwaClid === block.ctwaClid && cur.campaignName === (block.campaignName || '')) return false;
    const attribution = {
      source: 'ctwa', platform: 'meta', adId: block.adId || '', adName: block.adName || '', campaignId: block.campaignId || '', campaignName: block.campaignName || '',
      ctwaClid: block.ctwaClid || '', headline: block.headline || '', sourceUrl: block.sourceUrl || '', conversationId: conv.id, capturedAt: block.firstAt || null,
    };
    const sd = lead.sourceDetails && typeof lead.sourceDetails === 'object' ? lead.sourceDetails : {};
    await q(UID.lead).update({ where: { id: lead.id }, data: { metaAttribution: attribution, sourceDetails: { ...sd, ctwa: { adId: attribution.adId, campaignName: attribution.campaignName, conversationId: conv.id } } } });
    return true;
  } catch (e) {
    strapi.log.warn(`[connect-ctwa] lead link failed: ${e?.message || e}`);
    return false;
  }
}

// ---- report ----------------------------------------------------------------------------------------
/**
 * Pure. convs: [{ id, ctwa, leadId }], leads: [{ id, status }], deals: [{ leadId, stage, value }],
 * spendRows: [{ adId, campaignName, adName, spend }] (already limited to the range).
 */
function buildReport({ convs = [], leads = [], deals = [], spendRows = [] }) {
  const leadById = new Map(leads.map((l) => [l.id, l]));
  const dealsByLead = new Map();
  for (const d of deals) {
    if (d.leadId == null) continue;
    if (!dealsByLead.has(d.leadId)) dealsByLead.set(d.leadId, []);
    dealsByLead.get(d.leadId).push(d);
  }
  const ads = new Map();
  const ensure = (adId, seed = {}) => {
    const key = adId || '(unknown ad)';
    if (!ads.has(key)) ads.set(key, { adId: adId || '', adName: '', campaignId: '', campaignName: '', headline: '', conversations: 0, leads: 0, qualifiedLeads: 0, deals: 0, sales: 0, revenue: 0, spend: 0 });
    const a = ads.get(key);
    for (const k of ['adName', 'campaignId', 'campaignName', 'headline']) if (!a[k] && seed[k]) a[k] = seed[k];
    return a;
  };
  const seenLeads = new Set();
  for (const c of convs) {
    if (!c.ctwa) continue;
    const a = ensure(c.ctwa.adId, c.ctwa);
    a.conversations += 1;
    const lead = c.leadId != null ? leadById.get(c.leadId) : null;
    if (!lead || seenLeads.has(`${a.adId}:${lead.id}`)) continue;
    seenLeads.add(`${a.adId}:${lead.id}`);
    const mine = dealsByLead.get(lead.id) || [];
    const won = mine.filter((d) => String(d.stage).toLowerCase() === 'won');
    a.leads += 1;
    if (QUALIFIED.has(String(lead.status || '').toUpperCase()) || mine.length) a.qualifiedLeads += 1;
    a.deals += mine.length;
    a.sales += won.length;
    a.revenue += won.reduce((n, d) => n + num(d.value), 0);
  }
  for (const r of spendRows) {
    const key = s(r.adId, 120);
    if (!key || !ads.has(key)) continue; // spend of ads that never produced a chat is G24's job
    const a = ads.get(key);
    a.spend += num(r.spend);
    if (!a.adName && r.adName) a.adName = r.adName;
    if (!a.campaignName && r.campaignName) a.campaignName = r.campaignName;
  }
  const rows = [...ads.values()].map((a) => ({
    ...a, spend: Math.round(a.spend * 100) / 100, revenue: Math.round(a.revenue * 100) / 100,
    costPerLead: div(a.spend, a.leads), costPerSale: div(a.spend, a.sales), roas: div(a.revenue, a.spend),
  })).sort((x, y) => y.leads - x.leads || y.conversations - x.conversations);
  const t = rows.reduce((n, a) => { for (const k of ['conversations', 'leads', 'qualifiedLeads', 'deals', 'sales', 'revenue', 'spend']) n[k] += a[k]; return n; }, { conversations: 0, leads: 0, qualifiedLeads: 0, deals: 0, sales: 0, revenue: 0, spend: 0 });
  return { ads: rows, totals: { ...t, spend: Math.round(t.spend * 100) / 100, revenue: Math.round(t.revenue * 100) / 100, costPerLead: div(t.spend, t.leads), costPerSale: div(t.spend, t.sales), roas: div(t.revenue, t.spend) } };
}

/** Loads one org's CTWA conversations, leads, deals and spend for [from, to] (YYYY-MM-DD) and builds the report. */
async function report({ orgId, from, to }) {
  const convRows = await q(UID.conversation).findMany({
    where: { organization: orgId, createdAt: { $gte: new Date(`${from}T00:00:00.000Z`), $lte: new Date(`${to}T23:59:59.999Z`) } },
    select: ['id', 'metadata'], limit: 20000,
  });
  const convs = [];
  for (const c of convRows) {
    const ctwa = c.metadata?.ctwa;
    if (ctwa && (ctwa.adId || ctwa.ctwaClid)) convs.push({ id: c.id, ctwa, leadId: c.metadata?.crm?.leadCompanyId ?? null });
  }
  const leadIds = [...new Set(convs.map((c) => c.leadId).filter((x) => x != null))];
  const leads = leadIds.length ? await q(UID.lead).findMany({ where: { organization: orgId, id: { $in: leadIds } }, select: ['id', 'status'], limit: 20000 }) : [];
  const deals = leadIds.length ? (await q(UID.deal).findMany({ where: { organization: orgId, leadCompany: { id: { $in: leadIds } } }, populate: { leadCompany: { select: ['id'] } }, limit: 20000 })).map((d) => ({ stage: d.stage, value: d.value, leadId: d.leadCompany?.id ?? null })) : [];
  const spendRows = await q(UID.spend).findMany({ where: { organization: orgId, date: { $gte: from, $lte: to }, adId: { $notNull: true } }, limit: 20000 });
  return buildReport({ convs, leads, deals, spendRows });
}

module.exports = { normalizeReferral, fromGupshup, fromMeta, resolveCampaign, capture, publicView, applyToLead, buildReport, report };
