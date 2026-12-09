'use strict';

/**
 * Connect broadcasts (C8): bulk WhatsApp campaigns.
 *  - audience: Grow filter / saved view / contact ids / CSV rows, resolved when the broadcast starts
 *  - sending: every recipient goes through connect-inbox queueOutboundMessage, so the C20 consent gate,
 *    the C5 provider adapter (Gupshup) and retries are the same code path as one-to-one messages
 *  - throttle: tick() sends at most `throttlePerMinute` recipients per minute per broadcast
 *  - stats: derived live from the linked messages, so webhook status updates are reflected without extra hooks
 * Every query carries the organization id.
 */
const { normalizePhone } = require('./connect-phone');

const UID = {
  broadcast: 'api::connect-broadcast.broadcast',
  recipient: 'api::connect-broadcast.recipient',
  channel: 'api::connect.channel',
  conversation: 'api::connect.conversation',
  message: 'api::connect.message',
  contact: 'api::contact.contact',
  savedView: 'api::saved-view.saved-view',
};
const q = (uid) => strapi.db.query(uid);
const fail = (status, message, code) => Object.assign(new Error(message), { status, code });

const DEFAULT_THROTTLE = 60;
const MAX_THROTTLE = 1000;
const AUDIENCE_CAP = 20000;
const BATCH_GAP_MS = 50e3; // cron runs every minute; never send two batches inside one minute
const FILTERABLE = ['status', 'source', 'city', 'state', 'country', 'clientType', 'isCustomer', 'isVendor', 'assignedTo'];
const VAR_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'companyName', 'city', 'jobTitle'];
const EDITABLE = ['draft', 'scheduled'];

const tails = new Map();
async function withLock(key, fn) {
  const prev = tails.get(key) || Promise.resolve();
  let release;
  const next = new Promise((r) => (release = r));
  const tail = prev.then(() => next);
  tails.set(key, tail);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (tails.get(key) === tail) tails.delete(key);
  }
}

// ---- validation ----------------------------------------------------------------------------
function cleanMessage(m) {
  if (!m || typeof m !== 'object') throw fail(400, 'message is required');
  if (m.type === 'template') {
    const t = m.template || {};
    if (!t.id) throw fail(400, 'An approved template is required (template.id). Template management arrives with C7.', 'TEMPLATE_REQUIRED');
    const variables = Array.isArray(m.variables)
      ? m.variables.slice(0, 20).map((v) => ({ source: ['field', 'static', 'csv'].includes(v?.source) ? v.source : 'static', value: String(v?.value ?? '').slice(0, 200) }))
      : [];
    return {
      type: 'template',
      template: { id: String(t.id), name: t.name ? String(t.name).slice(0, 120) : null, language: t.language ? String(t.language).slice(0, 10) : null, category: ['marketing', 'utility', 'authentication'].includes(t.category) ? t.category : 'marketing' },
      variables,
    };
  }
  if (m.type === 'text') {
    const body = String(m.body || '').trim();
    if (!body) throw fail(400, 'Message text is required');
    return { type: 'text', body: body.slice(0, 4000) };
  }
  throw fail(400, 'message.type must be template or text');
}

function cleanAudience(a) {
  if (!a || typeof a !== 'object') throw fail(400, 'audience is required');
  if (a.type === 'filter') return { type: 'filter', filter: a.filter && typeof a.filter === 'object' && !Array.isArray(a.filter) ? a.filter : {} };
  if (a.type === 'saved_view') {
    const id = Number(a.savedViewId);
    if (!Number.isInteger(id) || id <= 0) throw fail(400, 'savedViewId is required');
    return { type: 'saved_view', savedViewId: id };
  }
  if (a.type === 'contacts') {
    const ids = [...new Set((Array.isArray(a.contactIds) ? a.contactIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    if (!ids.length) throw fail(400, 'Pick at least one contact');
    return { type: 'contacts', contactIds: ids.slice(0, AUDIENCE_CAP) };
  }
  if (a.type === 'csv') {
    const rows = (Array.isArray(a.rows) ? a.rows : []).slice(0, AUDIENCE_CAP).map((r) => Object.fromEntries(Object.entries(r || {}).slice(0, 30).map(([k, v]) => [String(k).slice(0, 40), String(v ?? '').slice(0, 200)])));
    if (!rows.length) throw fail(400, 'The CSV has no rows');
    return { type: 'csv', rows };
  }
  throw fail(400, 'audience.type must be filter, saved_view, contacts or csv');
}

const throttleOf = (v) => {
  if (v === undefined || v === null || v === '') return DEFAULT_THROTTLE;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > MAX_THROTTLE) throw fail(400, `throttlePerMinute must be a whole number from 1 to ${MAX_THROTTLE}`);
  return n;
};

async function ownChannel(orgId, id) {
  const ch = Number.isInteger(Number(id)) && Number(id) > 0 ? await q(UID.channel).findOne({ where: { id: Number(id), organization: orgId } }) : null;
  if (!ch) throw fail(400, 'Pick one of your channels');
  if (ch.type !== 'whatsapp') throw fail(400, 'Broadcasts support WhatsApp channels only');
  return ch;
}

// ---- CRUD ----------------------------------------------------------------------------------
const serialize = (b, extra = {}) => ({
  id: b.id, name: b.name, status: b.status, audience: b.audience, message: b.message, scheduledAt: b.scheduledAt || null,
  throttlePerMinute: b.throttlePerMinute, startedAt: b.startedAt || null, completedAt: b.completedAt || null,
  channel: b.channel ? { id: b.channel.id, name: b.channel.name, type: b.channel.type } : null,
  createdAt: b.createdAt, updatedAt: b.updatedAt, ...extra,
});

async function load(orgId, id) {
  const n = Number(id);
  const b = Number.isInteger(n) && n > 0 ? await q(UID.broadcast).findOne({ where: { id: n, organization: orgId }, populate: { channel: true, author: true } }) : null;
  if (!b) throw fail(404, 'Broadcast not found');
  return b;
}

async function create({ orgId, userId, input = {} }) {
  const name = String(input.name || '').trim();
  if (!name) throw fail(400, 'name is required');
  const channel = await ownChannel(orgId, input.channelId);
  const data = { name: name.slice(0, 120), status: 'draft', audience: cleanAudience(input.audience), message: cleanMessage(input.message), throttlePerMinute: throttleOf(input.throttlePerMinute), channel: channel.id, author: userId, organization: orgId };
  const b = await q(UID.broadcast).create({ data });
  return serialize(await load(orgId, b.id));
}

async function update({ orgId, id, input = {} }) {
  const b = await load(orgId, id);
  if (!EDITABLE.includes(b.status)) throw fail(409, 'Only draft or scheduled broadcasts can be edited');
  const data = {};
  if ('name' in input) {
    const n = String(input.name || '').trim();
    if (!n) throw fail(400, 'name is required');
    data.name = n.slice(0, 120);
  }
  if ('channelId' in input) data.channel = (await ownChannel(orgId, input.channelId)).id;
  if ('audience' in input) data.audience = cleanAudience(input.audience);
  if ('message' in input) data.message = cleanMessage(input.message);
  if ('throttlePerMinute' in input) data.throttlePerMinute = throttleOf(input.throttlePerMinute);
  await q(UID.broadcast).update({ where: { id: b.id }, data });
  return serialize(await load(orgId, b.id));
}

async function deleteRecipients(orgId, broadcastId) {
  for (;;) {
    const rows = await q(UID.recipient).findMany({ where: { organization: orgId, broadcast: broadcastId }, select: ['id'], limit: 500 });
    if (!rows.length) return;
    await q(UID.recipient).deleteMany({ where: { id: { $in: rows.map((r) => r.id) } } });
  }
}

async function remove({ orgId, id }) {
  const b = await load(orgId, id);
  if (['sending', 'scheduled', 'paused'].includes(b.status)) throw fail(409, 'Cancel the broadcast before deleting it');
  await deleteRecipients(orgId, b.id);
  await q(UID.broadcast).delete({ where: { id: b.id } });
  return { deleted: true };
}

async function list({ orgId, page = 1, pageSize = 25 }) {
  const limit = Math.min(Math.max(Number(pageSize) || 25, 1), 100);
  const offset = (Math.max(Number(page) || 1, 1) - 1) * limit;
  const where = { organization: orgId };
  const [rows, total] = await Promise.all([q(UID.broadcast).findMany({ where, populate: { channel: true }, orderBy: { id: 'desc' }, limit, offset }), q(UID.broadcast).count({ where })]);
  const out = [];
  for (const b of rows) out.push(serialize(b, { recipientCount: await q(UID.recipient).count({ where: { organization: orgId, broadcast: b.id } }) }));
  return { data: out, meta: { page: Number(page) || 1, pageSize: limit, total } };
}

// ---- audience ------------------------------------------------------------------------------
function contactWhere(orgId, filter = {}) {
  const where = { organization: orgId, phone: { $notNull: true } };
  const ignored = [];
  for (const [k, v] of Object.entries(filter || {})) {
    if (k === 'search') {
      const t = String(v || '').trim().slice(0, 80);
      if (t) where.$or = [{ firstName: { $containsi: t } }, { lastName: { $containsi: t } }, { phone: { $containsi: t } }, { email: { $containsi: t } }, { companyName: { $containsi: t } }];
    } else if (FILTERABLE.includes(k)) {
      if (v === '' || v === null || v === undefined) continue;
      where[k] = Array.isArray(v) ? { $in: v } : v;
    } else ignored.push(k);
  }
  return { where, ignored };
}

async function pageContacts(where) {
  const out = [];
  let after = 0;
  for (;;) {
    const rows = await q(UID.contact).findMany({ where: { ...where, id: { $gt: after } }, orderBy: { id: 'asc' }, limit: 500 });
    if (!rows.length) break;
    out.push(...rows);
    after = rows[rows.length - 1].id;
    if (out.length > AUDIENCE_CAP) throw fail(400, `The audience is larger than ${AUDIENCE_CAP} contacts. Narrow the filter.`);
  }
  return out;
}

/**
 * @returns {Promise<{entries: {contact?: object, phone: string|null, row?: object}[], ignoredFilters: string[]}>}
 * `dryRun` never creates contacts (CSV rows are only validated).
 */
async function resolveAudience(orgId, audience, { dryRun = false } = {}) {
  const a = cleanAudience(audience);
  let ignoredFilters = [];
  let contacts = [];
  if (a.type === 'filter' || a.type === 'saved_view') {
    let filter = a.filter;
    if (a.type === 'saved_view') {
      const v = await q(UID.savedView).findOne({ where: { id: a.savedViewId, organization: orgId } });
      if (!v) throw fail(404, 'Saved view not found');
      filter = v.config?.filters && typeof v.config.filters === 'object' && !Array.isArray(v.config.filters) ? v.config.filters : {};
    }
    const w = contactWhere(orgId, filter);
    ignoredFilters = w.ignored;
    contacts = await pageContacts(w.where);
  } else if (a.type === 'contacts') {
    contacts = await q(UID.contact).findMany({ where: { organization: orgId, id: { $in: a.contactIds } }, orderBy: { id: 'asc' }, limit: AUDIENCE_CAP });
  } else {
    const I = require('./connect-inbox');
    const entries = [];
    for (const row of a.rows) {
      const phone = normalizePhone(row.phone ?? row.Phone ?? row.mobile ?? row.Mobile, 'IN');
      if (!phone) {
        entries.push({ phone: null, row });
        continue;
      }
      if (dryRun) {
        entries.push({ phone, row });
        continue;
      }
      const { contact } = await I.matchOrCreateContact({ orgId, channelType: 'whatsapp', externalContactId: phone, profileName: row.name ?? row.Name, phone });
      entries.push({ contact, phone, row });
    }
    return { entries, ignoredFilters };
  }
  return { entries: contacts.map((c) => ({ contact: c, phone: normalizePhone(c.phone, 'IN') })), ignoredFilters };
}

const categoryOf = (message) => (message.type === 'template' ? message.template?.category || 'marketing' : 'marketing');

/** Dedupe by phone and classify every entry: sendable, or skipped with a reason. Consent is checked here and again at send time. */
async function classify(orgId, channel, message, entries, { checkConsent = true } = {}) {
  const consent = require('./connect-consent');
  const seen = new Set();
  const out = [];
  for (const e of entries) {
    if (!e.phone) {
      out.push({ ...e, skip: 'invalid_phone' });
      continue;
    }
    if (seen.has(e.phone)) {
      out.push({ ...e, skip: 'duplicate' });
      continue;
    }
    seen.add(e.phone);
    if (checkConsent && e.contact) {
      const r = await consent.canSendMessage({ org: orgId, contact: e.contact.id, channel, category: categoryOf(message) });
      if (!r.allowed) {
        out.push({ ...e, skip: r.reason });
        continue;
      }
    }
    out.push(e);
  }
  return out;
}

async function preview({ orgId, input = {} }) {
  const channel = await ownChannel(orgId, input.channelId);
  const message = input.message ? cleanMessage(input.message) : { type: 'template', template: { category: 'marketing' } };
  const isCsv = input.audience?.type === 'csv';
  const { entries, ignoredFilters } = await resolveAudience(orgId, input.audience, { dryRun: true });
  const rows = await classify(orgId, channel, message, entries, { checkConsent: !isCsv });
  const skipped = {};
  for (const r of rows) if (r.skip) skipped[r.skip] = (skipped[r.skip] || 0) + 1;
  return {
    total: rows.length,
    eligible: rows.filter((r) => !r.skip).length,
    skipped,
    ignoredFilters,
    consentChecked: !isCsv,
    sample: rows.filter((r) => !r.skip).slice(0, 5).map((r) => ({ name: r.contact ? [r.contact.firstName, r.contact.lastName].filter(Boolean).join(' ') : r.row?.name || null, phone: r.phone })),
  };
}

// ---- lifecycle -----------------------------------------------------------------------------
function paramsFor(message, contact, row) {
  if (message.type !== 'template') return null;
  return (message.variables || []).map((v) => {
    if (v.source === 'field') return VAR_FIELDS.includes(v.value) ? String(contact?.[v.value] ?? '') : '';
    if (v.source === 'csv') return String(row?.[v.value] ?? '');
    return v.value;
  });
}

const renderText = (body, contact) => String(body).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (VAR_FIELDS.includes(k) ? String(contact?.[k] ?? '') : ''));

/** Resolves the audience into recipient rows and moves the broadcast to `sending`. */
async function start({ orgId, id }) {
  return withLock(`bc:${id}`, async () => {
    const b = await load(orgId, id);
    if (!EDITABLE.includes(b.status)) throw fail(409, `A ${b.status} broadcast cannot be started`);
    if (!b.channel || b.channel.status === 'disabled') throw fail(409, 'The channel is not active');
    const { entries } = await resolveAudience(orgId, b.audience);
    const rows = await classify(orgId, b.channel, b.message, entries);
    if (!rows.some((r) => !r.skip)) throw fail(422, 'No contact in this audience can be messaged (check phone numbers and opt-in)', 'EMPTY_AUDIENCE');
    await deleteRecipients(orgId, b.id);
    for (const r of rows) {
      await q(UID.recipient).create({
        data: {
          organization: orgId, broadcast: b.id, contact: r.contact?.id ?? null, phone: r.phone, status: r.skip ? 'skipped' : 'pending', skipReason: r.skip || null,
          variables: r.skip ? null : { params: paramsFor(b.message, r.contact, r.row) },
        },
      });
    }
    await q(UID.broadcast).update({ where: { id: b.id }, data: { status: 'sending', startedAt: new Date(), lastBatchAt: null } });
    return serialize(await load(orgId, b.id));
  });
}

async function schedule({ orgId, id, scheduledAt, now = new Date() }) {
  const at = new Date(scheduledAt);
  if (Number.isNaN(+at) || at <= now) throw fail(400, 'scheduledAt must be a future date and time');
  const b = await load(orgId, id);
  if (!EDITABLE.includes(b.status)) throw fail(409, `A ${b.status} broadcast cannot be scheduled`);
  await q(UID.broadcast).update({ where: { id: b.id }, data: { status: 'scheduled', scheduledAt: at } });
  return serialize(await load(orgId, b.id));
}

async function setStatus({ orgId, id, action }) {
  const allowed = { pause: ['sending'], resume: ['paused'], cancel: ['draft', 'scheduled', 'sending', 'paused'] }[action];
  if (!allowed) throw fail(400, 'Unknown action');
  return withLock(`bc:${id}`, async () => {
    const b = await load(orgId, id);
    if (!allowed.includes(b.status)) throw fail(409, `Cannot ${action} a ${b.status} broadcast`);
    if (action === 'cancel') {
      for (;;) {
        const rows = await q(UID.recipient).findMany({ where: { organization: orgId, broadcast: b.id, status: 'pending' }, select: ['id'], limit: 500 });
        if (!rows.length) break;
        await q(UID.recipient).updateMany({ where: { id: { $in: rows.map((r) => r.id) } }, data: { status: 'skipped', skipReason: 'cancelled' } });
      }
      await q(UID.broadcast).update({ where: { id: b.id }, data: { status: 'cancelled', completedAt: new Date() } });
    } else {
      await q(UID.broadcast).update({ where: { id: b.id }, data: { status: action === 'pause' ? 'paused' : 'sending', ...(action === 'resume' ? { lastBatchAt: null } : {}) } });
    }
    return serialize(await load(orgId, b.id));
  });
}

// ---- sending -------------------------------------------------------------------------------
async function ensureConversation(orgId, channel, contact, phone, broadcastId) {
  let conv = await q(UID.conversation).findOne({ where: { organization: orgId, channel: channel.id, contact: contact.id, status: { $in: ['open', 'pending'] } }, orderBy: { id: 'desc' } });
  if (!conv) {
    conv = await q(UID.conversation).create({
      data: { organization: orgId, channel: channel.id, contact: contact.id, status: 'open', tags: [], unreadCount: 0, externalContactId: String(phone).replace(/^\+/, ''), metadata: { broadcastId } },
    });
  }
  return { ...conv, contact, channel };
}

const reasonFor = (e) => (e.code === 'CONSENT_BLOCKED' ? 'consent_blocked' : e.code === 'WINDOW_CLOSED' ? 'window_closed' : null);

/** Sends up to `limit` pending recipients. Used by tick() and by tests. */
async function processBatch({ orgId, id, limit, now = new Date() }) {
  return withLock(`bc:${id}`, async () => {
    const b = await load(orgId, id);
    if (b.status !== 'sending') return { processed: 0, status: b.status };
    const I = require('./connect-inbox');
    const n = Math.max(1, Math.min(limit ?? b.throttlePerMinute ?? DEFAULT_THROTTLE, MAX_THROTTLE));
    const rows = await q(UID.recipient).findMany({ where: { organization: orgId, broadcast: b.id, status: 'pending' }, populate: { contact: true }, orderBy: { id: 'asc' }, limit: n });
    let queued = 0;
    let skipped = 0;
    let failed = 0;
    let processed = 0;
    for (const r of rows) {
      const cur = await q(UID.broadcast).findOne({ where: { id: b.id, organization: orgId }, select: ['id', 'status'] });
      if (cur?.status !== 'sending') break; // paused / cancelled mid-batch
      processed += 1;
      try {
        if (!r.contact) throw fail(400, 'Contact no longer exists');
        const conv = await ensureConversation(orgId, b.channel, r.contact, r.phone, b.id);
        const message = b.message.type === 'template'
          ? { type: 'template', template: { ...b.message.template, params: r.variables?.params || [] } }
          : { type: 'text', body: renderText(b.message.body, r.contact), category: 'marketing' };
        const msg = await I.queueOutboundMessage({ orgId, conversation: conv, userId: b.author?.id ?? null, message });
        await q(UID.recipient).update({ where: { id: r.id }, data: { status: 'queued', message: msg.id, conversation: conv.id } });
        queued += 1;
      } catch (e) {
        const reason = reasonFor(e);
        if (reason) {
          await q(UID.recipient).update({ where: { id: r.id }, data: { status: 'skipped', skipReason: reason, errorMessage: String(e.message).slice(0, 300) } });
          skipped += 1;
        } else {
          await q(UID.recipient).update({ where: { id: r.id }, data: { status: 'failed', errorMessage: String(e.message || 'Could not queue').slice(0, 300) } });
          failed += 1;
        }
      }
    }
    const remaining = await q(UID.recipient).count({ where: { organization: orgId, broadcast: b.id, status: 'pending' } });
    const cur = await q(UID.broadcast).findOne({ where: { id: b.id, organization: orgId }, select: ['id', 'status'] });
    const data = { lastBatchAt: now };
    if (!remaining && cur?.status === 'sending') Object.assign(data, { status: 'completed', completedAt: new Date() });
    await q(UID.broadcast).update({ where: { id: b.id }, data });
    return { processed, queued, skipped, failed, remaining, status: data.status || cur?.status };
  });
}

/** Cron (every minute): start due scheduled broadcasts, then send one throttled batch for every broadcast that is sending. */
async function tick({ now = new Date() } = {}) {
  const due = await q(UID.broadcast).findMany({ where: { status: 'scheduled', scheduledAt: { $lte: now } }, populate: { organization: true }, limit: 50 });
  let started = 0;
  for (const b of due) {
    const orgId = b.organization?.id;
    if (!orgId) continue;
    try {
      await start({ orgId, id: b.id });
      started += 1;
    } catch (e) {
      await q(UID.broadcast).update({ where: { id: b.id }, data: { status: 'cancelled', completedAt: now } }); // nobody to message / channel gone: do not retry forever
      strapi.log.warn(`[connect-broadcasts] scheduled broadcast ${b.id} not started: ${e?.message || e}`);
    }
  }
  const active = await q(UID.broadcast).findMany({ where: { status: 'sending' }, populate: { organization: true }, limit: 100 });
  let sent = 0;
  for (const b of active) {
    const orgId = b.organization?.id;
    if (!orgId) continue;
    if (b.lastBatchAt && +now - +new Date(b.lastBatchAt) < BATCH_GAP_MS) continue;
    try {
      sent += (await processBatch({ orgId, id: b.id, now })).processed;
    } catch (e) {
      strapi.log.warn(`[connect-broadcasts] batch for broadcast ${b.id} failed: ${e?.message || e}`);
    }
  }
  return { started, sent };
}

// ---- stats ---------------------------------------------------------------------------------
const RANK = { queued: 0, sent: 1, delivered: 2, read: 3 };

/** Effective per-recipient state: the message status once one exists, otherwise the recipient's own. */
function effective(r) {
  const m = r.message;
  if (m && r.status === 'queued') return { state: m.status, error: m.status === 'failed' ? m.errorMessage || 'Delivery failed' : null };
  return { state: r.status, error: r.errorMessage || null };
}

async function stats({ orgId, id }) {
  const s = { total: 0, pending: 0, skipped: 0, skippedReasons: {}, queued: 0, sent: 0, delivered: 0, read: 0, replied: 0, failed: 0, errors: {}, clicks: null };
  let after = 0;
  for (;;) {
    const rows = await q(UID.recipient).findMany({
      where: { organization: orgId, broadcast: id, id: { $gt: after } }, orderBy: { id: 'asc' }, limit: 500,
      populate: { message: { select: ['status', 'errorMessage', 'sentAt'] }, conversation: { select: ['lastInboundAt'] } },
    });
    if (!rows.length) break;
    after = rows[rows.length - 1].id;
    for (const r of rows) {
      s.total += 1;
      const { state, error } = effective(r);
      if (state === 'pending') s.pending += 1;
      else if (state === 'skipped') {
        s.skipped += 1;
        s.skippedReasons[r.skipReason || 'other'] = (s.skippedReasons[r.skipReason || 'other'] || 0) + 1;
      } else if (state === 'failed') {
        s.failed += 1;
        const k = error || 'Unknown error';
        s.errors[k] = (s.errors[k] || 0) + 1;
      } else {
        const rank = RANK[state] ?? 0;
        if (rank === 0) s.queued += 1;
        if (rank >= 1) s.sent += 1; // cumulative funnel: read implies delivered implies sent
        if (rank >= 2) s.delivered += 1;
        if (rank >= 3) s.read += 1;
        const sentAt = r.message?.sentAt ? +new Date(r.message.sentAt) : 0;
        if (r.conversation?.lastInboundAt && +new Date(r.conversation.lastInboundAt) > sentAt) s.replied += 1;
      }
    }
  }
  return s;
}

async function get({ orgId, id }) {
  const b = await load(orgId, id);
  return serialize(b, { stats: await stats({ orgId, id: b.id }) });
}

async function listRecipients({ orgId, id, status, page = 1, pageSize = 50 }) {
  const b = await load(orgId, id);
  const limit = Math.min(Math.max(Number(pageSize) || 50, 1), 200);
  const offset = (Math.max(Number(page) || 1, 1) - 1) * limit;
  const where = { organization: orgId, broadcast: b.id };
  if (status === 'pending' || status === 'skipped') where.status = status;
  else if (status === 'failed') where.$or = [{ status: 'failed' }, { status: 'queued', message: { status: 'failed' } }];
  else if (['queued', 'sent', 'delivered', 'read'].includes(status)) {
    where.status = 'queued';
    where.message = { status };
  }
  const [rows, total] = await Promise.all([
    q(UID.recipient).findMany({ where, populate: { contact: true, message: { select: ['status', 'errorMessage'] } }, orderBy: { id: 'asc' }, limit, offset }),
    q(UID.recipient).count({ where }),
  ]);
  return {
    data: rows.map((r) => {
      const e = effective(r);
      return { id: r.id, phone: r.phone, name: r.contact ? [r.contact.firstName, r.contact.lastName].filter(Boolean).join(' ') : null, contactId: r.contact?.id ?? null, status: e.state, error: e.error, skipReason: r.skipReason || null };
    }),
    meta: { page: Number(page) || 1, pageSize: limit, total },
  };
}

async function savedViews({ orgId, userId }) {
  const rows = await q(UID.savedView).findMany({ where: { organization: orgId, $or: [{ shared: true }, { user: userId }] }, limit: 200 });
  return rows.filter((v) => v.config?.filters && typeof v.config.filters === 'object' && !Array.isArray(v.config.filters)).map((v) => ({ id: v.id, name: v.name, scope: v.scope }));
}

module.exports = {
  UID, FILTERABLE, DEFAULT_THROTTLE, MAX_THROTTLE, create, update, remove, list, get, preview, start, schedule, setStatus, processBatch, tick, stats, listRecipients, savedViews,
  resolveAudience, cleanMessage, cleanAudience,
};
