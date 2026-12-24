'use strict';

/**
 * Fudge Ads data layer. Every query carries the organization id taken from the verified session, never from the
 * request body. Platform calls go through providers.js (mock transport today). Nothing here spends money.
 */
const { getProvider, listProviders, validateFor } = require('./providers');

const UID = {
  account: 'api::ads.ad-account',
  campaign: 'api::ads.campaign',
  adSet: 'api::ads.ad-set',
  ad: 'api::ads.ad',
  creative: 'api::ads.creative',
  audience: 'api::ads.audience',
  snapshot: 'api::ads.report-snapshot',
  lead: 'api::ads.lead',
};
const q = (uid) => strapi.db.query(uid);
const fail = (status, message, code, details) => Object.assign(new Error(message), { status, code, details });
const num = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v) || 0);
const iso = (d) => d.toISOString().slice(0, 10);
const DAY = 86400000;
const relId = (r) => (r && typeof r === 'object' ? r.id : r ?? null);

/** What each list endpoint may filter and which fields a client may write. `own` = fields ignored on write. */
const KINDS = {
  campaign: { uid: UID.campaign, search: ['name'], filters: ['status', 'objective'], rel: ['account'], populate: { account: true, owner: true }, write: ['name', 'objective', 'status', 'budgetType', 'budget', 'startDate', 'endDate', 'notes'] },
  'ad-set': { uid: UID.adSet, search: ['name'], filters: ['status'], rel: ['campaign'], populate: { campaign: true, audience: true }, write: ['name', 'dailyBudget', 'optimizationGoal', 'bidStrategy', 'placements', 'targeting', 'startDate', 'endDate'] },
  ad: { uid: UID.ad, search: ['name', 'headline'], filters: ['status'], rel: ['campaign', 'adSet'], populate: { campaign: true, adSet: true, creative: true }, write: ['name', 'headline', 'primaryText', 'description', 'callToAction', 'destinationUrl'] },
  creative: { uid: UID.creative, search: ['name'], filters: ['type', 'status', 'aspect'], rel: ['account'], populate: { account: true }, write: ['name', 'type', 'assetUrl', 'thumbnailUrl', 'aspect', 'tags'] },
  audience: { uid: UID.audience, search: ['name'], filters: ['type', 'status'], rel: ['account'], populate: { account: true }, write: ['name', 'type', 'size', 'definition'] },
  lead: { uid: UID.lead, search: ['name', 'email', 'phone'], filters: ['status'], rel: ['campaign', 'account'], populate: { campaign: true, ad: true }, write: [] },
};

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));
const clean = (v, max = 255) => (v == null ? v : String(v).trim().slice(0, max));

// ---- shared lookups -------------------------------------------------------------------------
async function requireAccount(orgId, id) {
  const a = id != null ? await q(UID.account).findOne({ where: { id, organization: orgId } }) : null;
  if (!a) throw fail(404, 'Ad account not found.');
  return a;
}
async function ownedOr404(uid, orgId, id, populate) {
  const row = await q(uid).findOne({ where: { id, organization: orgId }, populate });
  if (!row) throw fail(404, 'Not found.');
  return row;
}

// ---- accounts -------------------------------------------------------------------------------
const accountView = (a) => ({ ...a, connectedBy: undefined, testMode: a.mode !== 'live' });

async function listAccounts({ orgId }) {
  const rows = await q(UID.account).findMany({ where: { organization: orgId }, orderBy: { createdAt: 'desc' } });
  return rows.map(accountView);
}

async function planLimit(orgId) {
  const access = (await require('../saas-access').getOrgAccess(strapi, orgId)).ads;
  return { limit: access?.limits?.adAccounts ?? null, used: access?.usage?.adAccounts ?? 0, tier: access?.tier || null };
}

async function discoverAccounts({ orgId, provider = 'meta' }) {
  const p = getProvider(provider);
  const { accounts } = await p.connect({ mode: 'test' });
  const taken = new Set((await q(UID.account).findMany({ where: { organization: orgId, status: { $ne: 'disconnected' } }, select: ['externalId'] })).map((a) => a.externalId));
  return { providers: listProviders(), mode: 'test', accounts: accounts.map((a) => ({ ...a, connected: taken.has(a.externalId) })) };
}

async function connectAccount({ orgId, userId, input }) {
  const provider = input.provider || 'meta';
  const p = getProvider(provider);
  const { accounts } = await p.connect({ mode: 'test' });
  const found = accounts.find((a) => a.externalId === input.externalId);
  if (!found) throw fail(400, 'Choose one of the ad accounts from the list.', 'ACCOUNT_NOT_FOUND');
  const existing = await q(UID.account).findOne({ where: { organization: orgId, provider, externalId: found.externalId } });
  if (existing && existing.status !== 'disconnected') throw fail(409, 'This ad account is already connected.');
  const { limit, used } = await planLimit(orgId);
  if (limit != null && used >= limit && !existing) {
    throw fail(402, `Your plan includes ${limit} ad account${limit === 1 ? '' : 's'}. Upgrade to connect more.`, 'PLAN_AD_ACCOUNT_LIMIT', { limit, used, app: 'ads', requiredTier: 'business' });
  }
  const data = { ...pick(found, ['name', 'currency', 'timezone', 'pageName', 'pixelId']), provider, mode: 'test', externalId: found.externalId, status: 'connected', lastError: null, connectedBy: userId, organization: orgId, autoPushLeads: Boolean(input.autoPushLeads) };
  const account = existing ? await q(UID.account).update({ where: { id: existing.id }, data }) : await q(UID.account).create({ data });
  require('../saas-access').invalidateOrgAccess(orgId);
  const synced = await syncAccount({ orgId, id: account.id, userId, quiet: true });
  return accountView(synced.account);
}

async function updateAccount({ orgId, id, input }) {
  await requireAccount(orgId, id);
  const data = {};
  if (input.name !== undefined) data.name = clean(input.name);
  if (input.autoPushLeads !== undefined) data.autoPushLeads = Boolean(input.autoPushLeads);
  return accountView(await q(UID.account).update({ where: { id }, data }));
}


/** deleteMany/updateMany cannot take relation filters (the generated SQL has ambiguous columns), so find the ids first. */
async function idsWhere(uid, where) {
  return (await q(uid).findMany({ where, select: ['id'] })).map((r) => r.id);
}
async function deleteWhere(uid, where) {
  const ids = await idsWhere(uid, where);
  for (let i = 0; i < ids.length; i += 200) await q(uid).deleteMany({ where: { id: { $in: ids.slice(i, i + 200) } } });
  return ids.length;
}

/**
 * Inserts many rows with their relations in a few statements instead of four per row (create() links one relation at a time,
 * which made a first sync take half a minute). Uses Strapi's own table and column metadata, so it follows the schema.
 */
async function bulkCreate(uid, rows) {
  if (!rows.length) return;
  const meta = strapi.db.metadata.get(uid);
  const knex = strapi.db.connection;
  const stamp = new Date();
  for (let i = 0; i < rows.length; i += 40) {
    const chunk = rows.slice(i, i + 40);
    const flat = chunk.map((row) => {
      const o = {};
      for (const [k, v] of Object.entries(row)) {
        const a = meta.attributes[k];
        if (!a || a.type === 'relation' || v === undefined) continue;
        o[a.columnName || k] = a.type === 'json' && v != null ? JSON.stringify(v) : v;
      }
      o[meta.attributes.createdAt?.columnName || 'created_at'] = stamp;
      o[meta.attributes.updatedAt?.columnName || 'updated_at'] = stamp;
      return o;
    });
    const out = await knex(meta.tableName).insert(flat).returning('id');
    const newIds = out.map((r) => (typeof r === 'object' ? r.id : r));
    for (const [k, a] of Object.entries(meta.attributes)) {
      if (a.type !== 'relation' || !a.joinTable) continue;
      const links = [];
      chunk.forEach((row, n) => { const target = row[k]; if (target != null) links.push({ [a.joinTable.joinColumn.name]: newIds[n], [a.joinTable.inverseJoinColumn.name]: target }); });
      if (links.length) await knex(a.joinTable.name).insert(links);
    }
  }
}

async function disconnectAccount({ orgId, id }) {
  await requireAccount(orgId, id);
  const row = await q(UID.account).update({ where: { id }, data: { status: 'disconnected' } });
  // Pause what is live, so nothing keeps "running" against an account we no longer manage.
  for (const cid of await idsWhere(UID.campaign, { organization: orgId, account: id, status: 'active' })) await q(UID.campaign).update({ where: { id: cid }, data: { status: 'paused' } });
  require('../saas-access').invalidateOrgAccess(orgId);
  return accountView(row);
}

// ---- sync (first sync seeds sample structure in test mode, then insights and leads) -----------
async function syncAccount({ orgId, id, userId, quiet = false }) {
  const account = await requireAccount(orgId, id);
  if (account.status === 'disconnected') throw fail(409, 'Reconnect this ad account to sync it.');
  const p = getProvider(account.provider);
  const campaignCount = await q(UID.campaign).count({ where: { organization: orgId, account: id } });
  if (campaignCount === 0 && account.mode !== 'live') await seedStructure({ orgId, account, p, userId });

  const today = new Date();
  const from = iso(new Date(today.getTime() - 59 * DAY));
  const to = iso(today);
  const campaigns = await q(UID.campaign).findMany({ where: { organization: orgId, account: id } });
  const rows = p.insights({ campaigns, from, to });
  await deleteWhere(UID.snapshot, { organization: orgId, account: id, date: { $gte: from } });
  const data = rows.map((r) => ({ ...r, campaign: r.campaignId, campaignId: undefined, currency: account.currency, account: id, organization: orgId }));
  await bulkCreate(UID.snapshot, data);
  await refreshMetrics({ orgId, accountId: id });

  const newLeads = await pullLeads({ orgId, account, p, campaigns, userId });
  const row = await q(UID.account).update({ where: { id }, data: { lastSyncedAt: new Date(), lastError: null, status: 'connected' } });
  if (!quiet && newLeads.created) await notify(orgId, [userId], { title: `${newLeads.created} new lead${newLeads.created === 1 ? '' : 's'} from ${account.name}`, message: 'Open Leads to push them to Grow.', href: '/leads' });
  return { account: row, snapshots: data.length, leads: newLeads };
}

async function seedStructure({ orgId, account, p, userId }) {
  const s = p.structure(account);
  const creative = {};
  for (const c of s.creatives) {
    const row = await q(UID.creative).create({ data: { ...pick(c, ['name', 'type', 'aspect', 'tags', 'assetUrl']), thumbnailUrl: c.assetUrl, status: 'ready', externalId: `mock_creative_${c.key}_${account.id}`, account: account.id, organization: orgId, createdByUser: userId || null } });
    creative[c.key] = row.id;
  }
  const audience = {};
  for (const u of s.audiences) {
    const row = await q(UID.audience).create({ data: { ...pick(u, ['name', 'type', 'size', 'definition']), status: 'ready', externalId: `mock_audience_${u.key}_${account.id}`, account: account.id, organization: orgId } });
    audience[u.key] = row.id;
  }
  for (const c of s.campaigns) {
    const camp = await q(UID.campaign).create({ data: { name: c.name, objective: c.objective, status: c.status, budgetType: 'daily', budget: c.budget, startDate: c.start, externalId: `${c.externalId}_${account.id}`, account: account.id, owner: userId || null, organization: orgId } });
    for (const set of c.adSets) {
      const as = await q(UID.adSet).create({ data: { name: set.name, status: c.status === 'paused' ? 'paused' : 'active', dailyBudget: set.dailyBudget, optimizationGoal: 'LEAD_GENERATION', placements: set.placements, targeting: set.targeting, startDate: c.start, externalId: `mock_adset_${set.key}_${camp.id}`, campaign: camp.id, audience: audience[set.audience] || null, account: account.id, organization: orgId } });
      for (const ad of set.ads) {
        await q(UID.ad).create({ data: { name: ad.name, status: c.status === 'paused' ? 'paused' : 'active', headline: ad.headline, primaryText: ad.primaryText, callToAction: ad.callToAction, destinationUrl: ad.destinationUrl, externalId: `mock_ad_${ad.key}_${camp.id}`, adSet: as.id, campaign: camp.id, creative: creative[ad.creative] || null, account: account.id, organization: orgId } });
      }
    }
  }
}

function sum(rows) {
  const t = { spend: 0, impressions: 0, reach: 0, clicks: 0, results: 0, revenue: 0 };
  for (const r of rows) for (const k of Object.keys(t)) t[k] += num(r[k]);
  return t;
}
const derive = (t) => ({
  ...t,
  spend: Math.round(t.spend * 100) / 100,
  ctr: t.impressions ? t.clicks / t.impressions : 0,
  cpc: t.clicks ? t.spend / t.clicks : 0,
  costPerResult: t.results ? t.spend / t.results : 0,
  roas: t.spend ? t.revenue / t.spend : 0,
});

/** Writes the last 30 days of numbers onto each campaign, ad set and ad, so lists need no join. */
async function refreshMetrics({ orgId, accountId }) {
  const from = iso(new Date(Date.now() - 29 * DAY));
  const rows = await q(UID.snapshot).findMany({ where: { organization: orgId, account: accountId, breakdown: 'none', date: { $gte: from } }, populate: { campaign: { select: ['id'] } } });
  const byCampaign = new Map();
  for (const r of rows) {
    const cid = relId(r.campaign);
    if (!byCampaign.has(cid)) byCampaign.set(cid, []);
    byCampaign.get(cid).push(r);
  }
  for (const [cid, list] of byCampaign) {
    const m = derive(sum(list));
    await q(UID.campaign).update({ where: { id: cid }, data: { metrics: m } });
    // Ad sets and ads share the campaign total by weight: the mock has no per-ad numbers, a live provider reports them.
    const sets = await q(UID.adSet).findMany({ where: { organization: orgId, campaign: cid } });
    const weight = sets.reduce((a, s) => a + (num(s.dailyBudget) || 1), 0) || 1;
    for (const s of sets) {
      const share = (num(s.dailyBudget) || 1) / weight;
      const sm = derive(Object.fromEntries(Object.entries(sum(list)).map(([k, v]) => [k, v * share])));
      await q(UID.adSet).update({ where: { id: s.id }, data: { metrics: sm } });
      const ads = await q(UID.ad).findMany({ where: { organization: orgId, adSet: s.id } });
      for (const a of ads) {
        const am = derive(Object.fromEntries(Object.entries(sum(list)).map(([k, v]) => [k, (v * share) / ads.length])));
        await q(UID.ad).update({ where: { id: a.id }, data: { metrics: am } });
      }
    }
  }
}

// ---- generic list / get / write for the simple kinds ----------------------------------------
async function list(kind, { orgId, query = {} }) {
  const k = KINDS[kind];
  const page = Math.max(1, parseInt(query.page || '1', 10));
  const pageSize = Math.min(Math.max(1, parseInt(query.pageSize || '50', 10)), 200);
  const where = { organization: orgId };
  for (const f of k.filters) if (query[f]) where[f] = query[f];
  for (const r of k.rel) if (query[`${r}Id`]) where[r] = Number(query[`${r}Id`]);
  const term = String(query.search || '').trim();
  if (term) where.$or = k.search.map((f) => ({ [f]: { $containsi: term } }));
  const [rows, total] = await Promise.all([
    q(k.uid).findMany({ where, populate: k.populate, orderBy: { createdAt: 'desc' }, offset: (page - 1) * pageSize, limit: pageSize }),
    q(k.uid).count({ where }),
  ]);
  return { data: rows.map(stripPrivate), meta: { pagination: { page, pageSize, total, pageCount: Math.ceil(total / pageSize) } } };
}

const stripPrivate = (row) => {
  const out = { ...row };
  for (const key of ['owner', 'connectedBy', 'createdByUser']) {
    if (out[key] && typeof out[key] === 'object') out[key] = { id: out[key].id, name: [out[key].firstName, out[key].lastName].filter(Boolean).join(' ') || out[key].username || null };
  }
  return out;
};

async function get(kind, { orgId, id }) {
  const k = KINDS[kind];
  const populate = kind === 'campaign' ? { account: true, owner: true } : k.populate;
  const row = await ownedOr404(k.uid, orgId, id, populate);
  if (kind !== 'campaign') return stripPrivate(row);
  const adSets = await q(UID.adSet).findMany({ where: { organization: orgId, campaign: id }, populate: { audience: true }, orderBy: { id: 'asc' } });
  const ads = await q(UID.ad).findMany({ where: { organization: orgId, campaign: id }, populate: { creative: true, adSet: { select: ['id'] } }, orderBy: { id: 'asc' } });
  return { ...stripPrivate(row), adSets, ads: ads.map((a) => ({ ...a, adSet: relId(a.adSet) })) };
}

// ---- creative files (uploaded through Strapi's /upload, the same route CRM and PM use) -----------
const FILE_RULES = {
  image: { mimes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], maxKb: 10 * 1024, label: 'Images' },
  video: { mimes: ['video/mp4', 'video/quicktime', 'video/webm'], maxKb: 200 * 1024, label: 'Videos' },
};
const ASPECT_RATIOS = [['1:1', 1], ['4:5', 0.8], ['9:16', 9 / 16], ['1.91:1', 1.91], ['16:9', 16 / 9]];
const nearestAspect = (w, h) => (w && h ? ASPECT_RATIOS.reduce((best, a) => (Math.abs(a[1] - w / h) < Math.abs(best[1] - w / h) ? a : best))[0] : null);

/** Reads a file Strapi already stored and turns it into creative fields. Checks the kind, the type and the size. */
async function creativeFromFile(fileId) {
  const file = await strapi.entityService.findOne('plugin::upload.file', Number(fileId));
  if (!file) throw fail(400, 'That file was not found. Upload it again.', 'FILE_NOT_FOUND');
  const type = Object.keys(FILE_RULES).find((t) => FILE_RULES[t].mimes.includes(file.mime));
  if (!type) throw fail(415, 'Use a JPG, PNG, WebP or GIF image, or an MP4, MOV or WebM video.', 'FILE_TYPE');
  if (Number(file.size) > FILE_RULES[type].maxKb) throw fail(413, `${FILE_RULES[type].label} can be up to ${FILE_RULES[type].maxKb / 1024} MB.`, 'FILE_TOO_LARGE');
  return { type, assetUrl: file.url, thumbnailUrl: type === 'image' ? file.url : null, aspect: nearestAspect(file.width, file.height) };
}

async function createSimple(kind, { orgId, userId, input }) {
  const k = KINDS[kind];
  const data = pick(input, k.write);
  if (kind === 'creative' || kind === 'audience') {
    if (!clean(data.name)) throw fail(400, 'A name is required.');
    const account = await requireAccount(orgId, Number(input.accountId));
    Object.assign(data, { account: account.id });
    if (kind === 'creative') {
      const uploaded = input.fileId ? await creativeFromFile(input.fileId) : null;
      if (uploaded) Object.assign(data, { type: uploaded.type, assetUrl: uploaded.assetUrl, thumbnailUrl: uploaded.thumbnailUrl, aspect: data.aspect || uploaded.aspect });
      else if (data.assetUrl && !/^https?:\/\//i.test(data.assetUrl)) throw fail(400, 'The asset link must start with http.');
      else if (!data.assetUrl) throw fail(400, 'Upload a file or paste a link to one.');
      Object.assign(data, { thumbnailUrl: data.thumbnailUrl !== undefined ? data.thumbnailUrl : data.assetUrl || null, status: 'ready', createdByUser: userId, externalId: `mock_creative_${Date.now().toString(36)}` });
    } else {
      if (data.type === 'lookalike') {
        if (!(await require('../saas-plans').hasFeature(strapi, orgId, 'ads.lookalikes'))) throw fail(402, 'Lookalike audiences are part of the Fudge Ads Business plan.', 'PLAN_FEATURE_REQUIRED', { feature: 'ads.lookalikes', app: 'ads', requiredTier: 'business' });
        if (!data.definition?.seedAudienceId) throw fail(400, 'Choose the audience to copy.');
      }
      Object.assign(data, { status: 'ready', size: data.size ?? (data.type === 'lookalike' ? 2100000 : null), externalId: `mock_audience_${Date.now().toString(36)}` });
    }
  }
  data.name = clean(data.name);
  return stripPrivate(await q(k.uid).create({ data: { ...data, organization: orgId } }));
}

async function updateSimple(kind, { orgId, id, input }) {
  const k = KINDS[kind];
  await ownedOr404(k.uid, orgId, id);
  const data = pick(input, k.write);
  if (data.name !== undefined) data.name = clean(data.name);
  return stripPrivate(await q(k.uid).update({ where: { id }, data }));
}

async function removeSimple(kind, { orgId, id }) {
  const k = KINDS[kind];
  await ownedOr404(k.uid, orgId, id);
  if (kind === 'creative') {
    const used = await q(UID.ad).count({ where: { organization: orgId, creative: id, status: { $ne: 'archived' } } });
    if (used) throw fail(409, `This creative is used by ${used} ad${used === 1 ? '' : 's'}. Archive those first.`, 'IN_USE');
  }
  if (kind === 'audience') {
    const used = await q(UID.adSet).count({ where: { organization: orgId, audience: id } });
    if (used) throw fail(409, `This audience is used by ${used} ad set${used === 1 ? '' : 's'}.`, 'IN_USE');
  }
  await q(k.uid).delete({ where: { id } });
  return { id };
}

// ---- campaign builder -----------------------------------------------------------------------
function cleanCampaign(input) {
  const d = pick(input, KINDS.campaign.write);
  d.name = clean(d.name);
  if (d.budget !== undefined) d.budget = d.budget === '' || d.budget == null ? null : Number(d.budget);
  d.startDate = d.startDate || null;
  d.endDate = d.endDate || null;
  delete d.status; // status only changes through publish / pause / resume / archive
  return d;
}

/** The whole guided form arrives as one tree: campaign, its ad sets, and each set's ads. Saved as drafts. */
async function saveCampaign({ orgId, userId, id, input }) {
  const account = await requireAccount(orgId, Number(input.accountId ?? (id ? (await ownedOr404(UID.campaign, orgId, id, { account: true })).account?.id : null)));
  if (account.status === 'disconnected') throw fail(409, 'This ad account is disconnected.');
  const base = cleanCampaign(input);
  if (!base.name) throw fail(400, 'Give the campaign a name.');
  let campaign;
  if (id) {
    const current = await ownedOr404(UID.campaign, orgId, id);
    if (['archived', 'completed'].includes(current.status)) throw fail(409, 'A finished campaign cannot be edited.');
    campaign = await q(UID.campaign).update({ where: { id }, data: base });
  } else {
    campaign = await q(UID.campaign).create({ data: { ...base, status: 'draft', account: account.id, owner: userId, organization: orgId } });
  }
  const sets = Array.isArray(input.adSets) ? input.adSets : [];
  const keepSets = [];
  const keepAds = [];
  for (const s of sets) {
    const sd = { ...pick(s, KINDS['ad-set'].write), name: clean(s.name) || `${campaign.name}: ad set` };
    if (sd.dailyBudget != null) sd.dailyBudget = Number(sd.dailyBudget) || null;
    sd.optimizationGoal = sd.optimizationGoal || require('./providers').OPTIMIZATION[base.objective || campaign.objective];
    const audience = s.audienceId ? await q(UID.audience).findOne({ where: { id: Number(s.audienceId), organization: orgId } }) : null;
    let set;
    if (s.id) {
      await ownedOr404(UID.adSet, orgId, s.id);
      set = await q(UID.adSet).update({ where: { id: s.id }, data: { ...sd, audience: audience?.id || null } });
    } else {
      set = await q(UID.adSet).create({ data: { ...sd, status: 'draft', campaign: campaign.id, audience: audience?.id || null, account: account.id, organization: orgId } });
    }
    keepSets.push(set.id);
    for (const a of Array.isArray(s.ads) ? s.ads : []) {
      const ad = { ...pick(a, KINDS.ad.write), name: clean(a.name) || `${set.name}: ad` };
      const creative = a.creativeId ? await q(UID.creative).findOne({ where: { id: Number(a.creativeId), organization: orgId } }) : null;
      let row;
      if (a.id) {
        await ownedOr404(UID.ad, orgId, a.id);
        row = await q(UID.ad).update({ where: { id: a.id }, data: { ...ad, creative: creative?.id || null } });
      } else {
        row = await q(UID.ad).create({ data: { ...ad, status: 'draft', adSet: set.id, campaign: campaign.id, creative: creative?.id || null, account: account.id, organization: orgId } });
      }
      keepAds.push(row.id);
    }
  }
  if (id) {
    await deleteWhere(UID.ad, { organization: orgId, campaign: id, id: { $notIn: keepAds.length ? keepAds : [0] }, status: 'draft' });
    await deleteWhere(UID.adSet, { organization: orgId, campaign: id, id: { $notIn: keepSets.length ? keepSets : [0] }, status: 'draft' });
  }
  return get('campaign', { orgId, id: campaign.id });
}

/** Checks the whole tree against the platform's rules. Returns a list of { where, message }. */
async function checkCampaign({ orgId, id }) {
  const c = await get('campaign', { orgId, id });
  const account = await requireAccount(orgId, relId(c.account));
  const ctx = { currency: account.currency };
  const check = (kind, input, extra) => validateFor(account.provider, kind, input, { ...ctx, ...extra });
  const issues = [];
  check('campaign', c).forEach((m) => issues.push({ where: 'Campaign', message: m }));
  if (!c.adSets.length) issues.push({ where: 'Ad sets', message: 'Add at least one ad set.' });
  for (const s of c.adSets) {
    check('ad-set', s).forEach((m) => issues.push({ where: s.name, message: m }));
    const ads = c.ads.filter((a) => a.adSet === s.id);
    if (!ads.length) issues.push({ where: s.name, message: 'Add at least one ad.' });
    for (const a of ads) check('ad', { ...a, creative: relId(a.creative) }, { placements: s.placements }).forEach((m) => issues.push({ where: `${s.name} / ${a.name}`, message: m }));
  }
  return { campaign: c, account, issues };
}

async function publishCampaign({ orgId, userId, id }) {
  const { campaign: c, account, issues } = await checkCampaign({ orgId, id });
  if (account.status !== 'connected') throw fail(409, 'The ad account needs to be connected first.');
  if (!['draft', 'error'].includes(c.status)) throw fail(409, 'Only a draft campaign can be published.');
  if (issues.length) throw fail(422, `${issues.length} thing${issues.length === 1 ? '' : 's'} to fix before publishing.`, 'VALIDATION', { issues });
  const p = getProvider(account.provider);
  const scheduled = c.startDate && c.startDate > iso(new Date());
  try {
    const cr = await p.publish('campaign', { input: c, ctx: { currency: account.currency } });
    await q(UID.campaign).update({ where: { id }, data: { externalId: cr.externalId, status: scheduled ? 'scheduled' : 'active', lastError: null } });
    for (const s of c.adSets) {
      const sr = await p.publish('ad-set', { input: s, ctx: { currency: account.currency } });
      await q(UID.adSet).update({ where: { id: s.id }, data: { externalId: sr.externalId, status: scheduled ? 'draft' : 'active' } });
      for (const a of c.ads.filter((x) => x.adSet === s.id)) {
        const ar = await p.publish('ad', { input: { ...a, creative: relId(a.creative) }, ctx: { currency: account.currency, placements: s.placements } });
        await q(UID.ad).update({ where: { id: a.id }, data: { externalId: ar.externalId, status: ar.status } });
      }
    }
  } catch (e) {
    await q(UID.campaign).update({ where: { id }, data: { status: 'error', lastError: String(e.message).slice(0, 250) } });
    await notify(orgId, [userId], { title: `Could not publish ${c.name}`, message: e.message, href: `/campaigns/${id}`, type: 'warning' });
    throw e.status ? e : fail(502, 'The ad platform did not accept the campaign.', 'PLATFORM_ERROR');
  }
  await notify(orgId, [userId, relId(c.owner)], { title: `${c.name} is published`, message: scheduled ? `It starts on ${c.startDate}.` : 'Test mode: nothing is spent.', href: `/campaigns/${id}` });
  return get('campaign', { orgId, id });
}

const ACTIONS = { pause: ['paused', ['active', 'scheduled']], resume: ['active', ['paused']], archive: ['archived', ['draft', 'paused', 'active', 'error', 'completed', 'scheduled']] };

async function setCampaignStatus({ orgId, id, action }) {
  const rule = ACTIONS[action];
  if (!rule) throw fail(400, 'Unknown action.');
  const c = await ownedOr404(UID.campaign, orgId, id, { account: true });
  if (!rule[1].includes(c.status)) throw fail(409, `A ${c.status} campaign cannot be ${action}d.`);
  if (action === 'resume' && c.account?.status !== 'connected') throw fail(409, 'The ad account needs to be connected first.');
  if (c.externalId) await getProvider(c.account?.provider || 'meta').setStatus('campaign', c.externalId, rule[0]);
  await q(UID.campaign).update({ where: { id }, data: { status: rule[0] } });
  const child = rule[0];
  const setIds = await idsWhere(UID.adSet, { organization: orgId, campaign: id, status: { $in: action === 'resume' ? ['paused'] : ['active', 'paused', 'draft'] } });
  if (setIds.length) await q(UID.adSet).updateMany({ where: { id: { $in: setIds } }, data: { status: child } });
  const adIds = await idsWhere(UID.ad, { organization: orgId, campaign: id, status: { $in: action === 'resume' ? ['paused'] : ['active', 'paused', 'draft', 'in_review'] } });
  if (adIds.length) await q(UID.ad).updateMany({ where: { id: { $in: adIds } }, data: { status: child } });
  return get('campaign', { orgId, id });
}

async function removeCampaign({ orgId, id }) {
  const c = await ownedOr404(UID.campaign, orgId, id);
  if (!['draft', 'error', 'archived'].includes(c.status)) throw fail(409, 'Pause and archive a running campaign before deleting it.');
  await deleteWhere(UID.ad, { organization: orgId, campaign: id });
  await deleteWhere(UID.adSet, { organization: orgId, campaign: id });
  await deleteWhere(UID.snapshot, { organization: orgId, campaign: id });
  await q(UID.campaign).delete({ where: { id } });
  return { id };
}

// ---- reports -------------------------------------------------------------------------------
function range(query) {
  const to = /^\d{4}-\d{2}-\d{2}$/.test(query.to || '') ? query.to : iso(new Date());
  const from = /^\d{4}-\d{2}-\d{2}$/.test(query.from || '') ? query.from : iso(new Date(Date.parse(`${to}T00:00:00Z`) - 29 * DAY));
  if (from > to) throw fail(400, 'The start date is after the end date.');
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1;
  if (days > 366) throw fail(400, 'Pick a range of a year or less.');
  const prevTo = iso(new Date(Date.parse(`${from}T00:00:00Z`) - DAY));
  const prevFrom = iso(new Date(Date.parse(`${prevTo}T00:00:00Z`) - (days - 1) * DAY));
  return { from, to, days, prevFrom, prevTo };
}

async function report({ orgId, query = {} }) {
  const r = range(query);
  const breakdown = ['age', 'gender', 'placement', 'device'].includes(query.breakdown) ? query.breakdown : 'none';
  if (breakdown !== 'none' && !(await require('../saas-plans').hasFeature(strapi, orgId, 'ads.breakdowns'))) {
    throw fail(402, 'Report breakdowns are part of the Fudge Ads Business plan.', 'PLAN_FEATURE_REQUIRED', { feature: 'ads.breakdowns', app: 'ads', requiredTier: 'business' });
  }
  const where = { organization: orgId };
  if (query.accountId) where.account = Number(query.accountId);
  if (query.campaignId) where.campaign = Number(query.campaignId);
  const fetch = (from, to, bd) => q(UID.snapshot).findMany({ where: { ...where, breakdown: bd, date: { $gte: from, $lte: to } }, populate: { campaign: { select: ['id', 'name', 'objective'] } } });
  const [now, prev, split] = await Promise.all([fetch(r.from, r.to, 'none'), fetch(r.prevFrom, r.prevTo, 'none'), breakdown === 'none' ? [] : fetch(r.from, r.to, breakdown)]);

  const byDate = new Map();
  for (const s of now) { if (!byDate.has(s.date)) byDate.set(s.date, []); byDate.get(s.date).push(s); }
  const series = [];
  for (let t = Date.parse(`${r.from}T00:00:00Z`); t <= Date.parse(`${r.to}T00:00:00Z`); t += DAY) {
    const date = iso(new Date(t));
    series.push({ date, ...derive(sum(byDate.get(date) || [])) });
  }
  const group = (rows, keyOf, nameOf) => {
    const m = new Map();
    for (const s of rows) { const k = keyOf(s); if (!m.has(k)) m.set(k, { key: k, name: nameOf(s), rows: [] }); m.get(k).rows.push(s); }
    return [...m.values()].map((g) => ({ key: g.key, name: g.name, ...derive(sum(g.rows)) })).sort((a, b) => b.spend - a.spend);
  };
  return {
    range: r,
    breakdown,
    totals: derive(sum(now)),
    previous: derive(sum(prev)),
    series,
    campaigns: group(now, (s) => relId(s.campaign), (s) => s.campaign?.name || s.campaignName || 'Deleted campaign'),
    breakdownRows: breakdown === 'none' ? [] : group(split, (s) => s.breakdownValue, (s) => s.breakdownValue),
    testMode: true,
  };
}

// ---- overview (Home) ------------------------------------------------------------------------
async function overview({ orgId }) {
  const [accounts, campaigns, creatives, audiences] = await Promise.all([
    q(UID.account).count({ where: { organization: orgId, status: { $ne: 'disconnected' } } }),
    q(UID.campaign).count({ where: { organization: orgId, status: { $in: ['active', 'scheduled', 'paused', 'completed'] } } }),
    q(UID.creative).count({ where: { organization: orgId } }),
    q(UID.audience).count({ where: { organization: orgId } }),
  ]);
  const live = await q(UID.campaign).count({ where: { organization: orgId, status: 'active' } });
  const unpushed = await q(UID.lead).count({ where: { organization: orgId, status: 'new' } });
  const rep = accounts ? await report({ orgId, query: {} }) : null;
  return {
    accounts, campaigns, liveCampaigns: live, creatives, audiences, unpushedLeads: unpushed,
    totals: rep?.totals || null, previous: rep?.previous || null, series: rep?.series || [], topCampaigns: (rep?.campaigns || []).slice(0, 5),
    setup: { accountConnected: accounts > 0, creativeAdded: creatives > 0, audienceAdded: audiences > 0, campaignPublished: campaigns > 0 },
    testMode: true,
  };
}

// ---- leads -> Grow --------------------------------------------------------------------------
async function pullLeads({ orgId, account, p, campaigns, userId }) {
  const since = iso(new Date(Date.now() - 13 * DAY));
  const incoming = p.leads({ campaigns, since });
  let created = 0;
  for (const l of incoming) {
    const seen = await q(UID.lead).findOne({ where: { organization: orgId, externalId: l.externalId } });
    if (seen) continue;
    await q(UID.lead).create({ data: { ...pick(l, ['name', 'email', 'phone', 'formName', 'externalId', 'receivedAt']), status: 'new', campaign: l.campaignId, account: account.id, organization: orgId } });
    created += 1;
  }
  let pushed = 0;
  if (account.autoPushLeads && created) pushed = (await pushLeads({ orgId, userId, accountId: account.id, quiet: true })).pushed;
  return { created, pushed };
}

async function growAvailable(orgId) {
  const access = (await require('../saas-access').getOrgAccess(strapi, orgId)).crm;
  return access?.access === 'full';
}

/** Pushes new leads into Grow through the same intake every other lead source uses (deduped on email or phone). */
async function pushLeads({ orgId, userId, ids, accountId, quiet = false }) {
  if (!(await growAvailable(orgId))) throw fail(422, 'Add Fudge Grow to your workspace to receive these leads.', 'GROW_NOT_AVAILABLE');
  const where = { organization: orgId, status: { $in: ['new', 'failed'] } };
  if (Array.isArray(ids) && ids.length) where.id = { $in: ids.map(Number) };
  if (accountId) where.account = accountId;
  const rows = await q(UID.lead).findMany({ where, populate: { campaign: true, account: { select: ['provider'] } }, limit: 500 });
  const { ingestLead } = require('../lead-ingest');
  const out = { pushed: 0, merged: 0, failed: 0 };
  for (const l of rows) {
    try {
      const res = await ingestLead(strapi, {
        orgId, source: 'ADS', sourceLabel: 'Fudge Ads', sourceKey: 'fudge-ads', externalId: l.externalId,
        lead: { fullName: l.name, email: l.email, phone: l.phone, message: l.campaign?.name ? `Form lead from the "${l.campaign.name}" campaign` : undefined },
        sourceDetails: { campaignId: l.campaign?.id, campaign: l.campaign?.name, form: l.formName, platform: l.account?.provider || 'meta' },
      });
      const merged = res.status === 'merged' || res.status === 'duplicate_delivery';
      await q(UID.lead).update({ where: { id: l.id }, data: { status: merged ? 'merged' : 'pushed', growLeadId: res.leadCompanyId || null, error: null } });
      out[merged ? 'merged' : 'pushed'] += 1;
    } catch (e) {
      await q(UID.lead).update({ where: { id: l.id }, data: { status: 'failed', error: String(e.message).slice(0, 200) } });
      out.failed += 1;
    }
  }
  if (!quiet && rows.length) await notify(orgId, [userId], { title: `${out.pushed + out.merged} lead${out.pushed + out.merged === 1 ? '' : 's'} sent to Grow`, message: out.failed ? `${out.failed} could not be sent.` : 'They are in Grow now.', href: '/leads' });
  return out;
}

// ---- notifications --------------------------------------------------------------------------
async function notify(orgId, userIds, { title, message, href, type = 'info' }) {
  try {
    const ids = [...new Set(userIds.filter((x) => x != null).map(Number))];
    if (!ids.length) return;
    await require('../notification-emitter').notifyUsers(strapi, { userIds: ids, organizationId: orgId, type, title, message, data: { app: 'ads', href } });
  } catch (e) {
    strapi.log.warn(`ads notification failed: ${e.message}`);
  }
}

module.exports = {
  UID, KINDS, fail, derive, sum, range,
  listAccounts, discoverAccounts, connectAccount, updateAccount, disconnectAccount, syncAccount, planLimit,
  list, get, createSimple, updateSimple, removeSimple,
  saveCampaign, checkCampaign, publishCampaign, setCampaignStatus, removeCampaign,
  report, overview, pushLeads,
};
