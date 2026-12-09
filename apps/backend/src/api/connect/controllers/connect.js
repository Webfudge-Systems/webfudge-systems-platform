'use strict';

/**
 * Connect (C2, SaaS only): channels, conversations, messages + realtime stream.
 * Auth: global jwt-auth (JWT + X-Organization-Id); app subscription: middlewares/app-access.js.
 * Every query filters by ctx.state.orgId. Credentials are encrypted and never returned.
 */
const { isSaas } = require('../../../utils/platform');
const { canManageOrganizationProfile } = require('../../../utils/rbac');
const { encryptCredentials } = require('../../../utils/connect-crypto');
const realtime = require('../../../utils/connect-realtime');
const I = require('../../../utils/connect-inbox');
const X = require('../../../utils/connect-inbox-ext');

const CHANNEL_TYPES = ['whatsapp', 'instagram', 'messenger', 'webchat', 'email', 'sms'];
const PROVIDERS = ['gupshup', 'meta_cloud', 'meta_graph', 'google', 'microsoft', 'forwarding', 'none'];
const STATUSES = ['open', 'pending', 'resolved'];
const q = (uid) => strapi.db.query(uid);
const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};
const intId = (v) => {
  const n = parseInt(String(v), 10);
  return Number.isNaN(n) || n <= 0 ? null : n;
};

function gate(ctx) {
  if (!isSaas()) return ctx.notFound('Not available'), false;
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials'), false;
  if (!ctx.state.orgId) return ctx.forbidden('No active organization'), false;
  return true;
}
function gateAdmin(ctx) {
  if (!gate(ctx)) return false;
  if (!canManageOrganizationProfile(ctx)) return ctx.forbidden('Only organization admins can manage channels'), false;
  return true;
}

const cleanTags = (t) => [...new Set((Array.isArray(t) ? t : []).map((x) => String(x).trim().toLowerCase()).filter(Boolean))].slice(0, 30);

// ---- channels ----------------------------------------------------------------------------
async function listChannels(ctx) {
  if (!gate(ctx)) return;
  const rows = await q(I.UID.channel).findMany({ where: { organization: ctx.state.orgId }, orderBy: { id: 'asc' } });
  ctx.body = { data: rows.map(I.serializeChannel) };
}

async function createChannel(ctx) {
  if (!gateAdmin(ctx)) return;
  const b = body(ctx);
  if (!CHANNEL_TYPES.includes(b.type)) return ctx.badRequest(`type must be one of ${CHANNEL_TYPES.join(', ')}`);
  if (b.provider && !PROVIDERS.includes(b.provider)) return ctx.badRequest(`provider must be one of ${PROVIDERS.join(', ')}`);
  if (!String(b.name || '').trim()) return ctx.badRequest('name is required');
  const data = { name: String(b.name).trim(), type: b.type, provider: b.provider || 'none', externalId: b.externalId ? String(b.externalId) : null, status: 'active', organization: ctx.state.orgId };
  if (data.externalId) {
    const dup = await q(I.UID.channel).findOne({ where: { organization: ctx.state.orgId, type: data.type, externalId: data.externalId } });
    if (dup) return ctx.badRequest('A channel with this identifier already exists');
  }
  if (b.credentials && typeof b.credentials === 'object') Object.assign(data, I.credentialColumns(b.credentials, encryptCredentials));
  const row = await q(I.UID.channel).create({ data });
  ctx.status = 201;
  ctx.body = { data: I.serializeChannel(row) };
}

async function ownChannel(ctx) {
  const id = intId(ctx.params.id);
  return id ? q(I.UID.channel).findOne({ where: { id, organization: ctx.state.orgId } }) : null;
}

async function getChannel(ctx) {
  if (!gate(ctx)) return;
  const row = await ownChannel(ctx);
  if (!row) return ctx.notFound('Channel not found');
  ctx.body = { data: I.serializeChannel(row) };
}

async function updateChannel(ctx) {
  if (!gateAdmin(ctx)) return;
  const row = await ownChannel(ctx);
  if (!row) return ctx.notFound('Channel not found');
  const b = body(ctx);
  const data = {};
  if (b.name !== undefined) data.name = String(b.name).trim();
  if (b.provider !== undefined) {
    if (!PROVIDERS.includes(b.provider)) return ctx.badRequest('Invalid provider');
    data.provider = b.provider;
  }
  if (b.status !== undefined) {
    if (!['active', 'disabled'].includes(b.status)) return ctx.badRequest('status must be active or disabled');
    data.status = b.status;
  }
  if (b.externalId !== undefined) data.externalId = b.externalId ? String(b.externalId) : null;
  if (b.credentials && typeof b.credentials === 'object') Object.assign(data, I.credentialColumns(b.credentials, encryptCredentials));
  const updated = await q(I.UID.channel).update({ where: { id: row.id }, data });
  ctx.body = { data: I.serializeChannel(updated) };
}

async function removeChannel(ctx) {
  if (!gateAdmin(ctx)) return;
  const row = await ownChannel(ctx);
  if (!row) return ctx.notFound('Channel not found');
  const used = await q(I.UID.conversation).count({ where: { organization: ctx.state.orgId, channel: row.id } });
  if (used) {
    await q(I.UID.channel).update({ where: { id: row.id }, data: { status: 'disabled' } });
    ctx.body = { data: { id: row.id, disabled: true } };
    return;
  }
  await q(I.UID.channel).delete({ where: { id: row.id } });
  ctx.body = { data: { id: row.id, deleted: true } };
}

// ---- conversations -----------------------------------------------------------------------
async function listConversations(ctx) {
  if (!gate(ctx)) return;
  const { scope = 'all', channel, status, tag, search } = ctx.query;
  const role = await X.resolveRole(ctx);
  const where = { organization: ctx.state.orgId };
  if (scope === 'mine') where.assignee = ctx.state.user.id;
  else if (scope === 'unassigned') where.assignee = null;
  else if (!X.isPrivileged(role)) where.$or = [{ assignee: null }, { assignee: ctx.state.user.id }]; // agents: mine + unassigned
  if (channel) where.channel = intId(channel) || -1;
  if (status) {
    if (!STATUSES.includes(status)) return ctx.badRequest('Invalid status');
    where.status = status;
  }
  const page = Math.max(1, intId(ctx.query.page) || 1);
  const pageSize = Math.min(100, intId(ctx.query.pageSize) || 25);
  let rows = await q(I.UID.conversation).findMany({ where, populate: I.CONV_POPULATE, orderBy: { lastMessageAt: 'desc' }, limit: 1000 });
  if (tag) rows = rows.filter((c) => (c.tags || []).includes(String(tag).toLowerCase()));
  if (search) {
    const s = String(search).toLowerCase();
    rows = rows.filter((c) => [c.contact?.firstName, c.contact?.lastName, c.contact?.phone, c.contact?.email, c.lastMessagePreview].some((v) => String(v || '').toLowerCase().includes(s)));
  }
  const total = rows.length;
  ctx.body = { data: rows.slice((page - 1) * pageSize, page * pageSize).map(I.serializeConversation), meta: { pagination: { page, pageSize, total } } };
}

async function ownConversation(ctx) {
  const id = intId(ctx.params.id);
  const c = id ? await I.loadConversation(ctx.state.orgId, id) : null;
  if (!c) return null;
  return X.canSee(await X.resolveRole(ctx), ctx.state.user.id, c) ? c : null; // agents can't open others' threads
}

async function getConversation(ctx) {
  if (!gate(ctx)) return;
  const c = await ownConversation(ctx);
  if (!c) return ctx.notFound('Conversation not found');
  ctx.body = { data: I.serializeConversation(c) };
}

async function patchConversation(ctx, data) {
  const before = data.status ? await q(I.UID.conversation).findOne({ where: { id: ctx.params.id ? intId(ctx.params.id) : 0, organization: ctx.state.orgId } }) : null;
  const updated = await q(I.UID.conversation).update({ where: { id: ctx.params.id ? intId(ctx.params.id) : 0 }, data });
  if (before && before.status !== data.status) require('../../../utils/workflows').emit(strapi, 'conversation.status_changed', { orgId: ctx.state.orgId, eventId: `conversation.status_changed:${updated.id}:${data.status}:${Date.now()}`, payload: { conversation: { id: updated.id, status: data.status, previousStatus: before.status } } }); // P6
  if (before && data.status === 'resolved' && before.status !== 'resolved') require('../../../utils/connect-ai/features').afterResolved(strapi, { orgId: ctx.state.orgId, conversationId: updated.id }); // C15 auto summary
  const full = await I.loadConversation(ctx.state.orgId, updated.id);
  const out = I.serializeConversation(full);
  realtime.publish(ctx.state.orgId, { type: 'conversation.updated', conversation: out });
  ctx.body = { data: out };
}

async function assignConversation(ctx) {
  if (!gate(ctx)) return;
  const c = await ownConversation(ctx);
  if (!c) return ctx.notFound('Conversation not found');
  const userId = ctx.request.body?.userId ?? body(ctx).userId;
  let assignee = null;
  if (userId !== null && userId !== undefined) {
    assignee = intId(userId);
    const member = assignee && (await q('api::organization-user.organization-user').findOne({ where: { organization: ctx.state.orgId, user: assignee, isActive: true } }));
    if (!member) return ctx.badRequest('User is not an active member of this organization');
  }
  return patchConversation(ctx, { assignee });
}

async function setConversationStatus(ctx) {
  if (!gate(ctx)) return;
  const c = await ownConversation(ctx);
  if (!c) return ctx.notFound('Conversation not found');
  const status = body(ctx).status;
  if (!STATUSES.includes(status)) return ctx.badRequest(`status must be one of ${STATUSES.join(', ')}`);
  return patchConversation(ctx, { status, resolvedAt: status === 'resolved' ? new Date() : null });
}

async function setConversationTags(ctx) {
  if (!gate(ctx)) return;
  const c = await ownConversation(ctx);
  if (!c) return ctx.notFound('Conversation not found');
  return patchConversation(ctx, { tags: cleanTags(body(ctx).tags) });
}

async function markRead(ctx) {
  if (!gate(ctx)) return;
  const c = await ownConversation(ctx);
  if (!c) return ctx.notFound('Conversation not found');
  return patchConversation(ctx, { unreadCount: 0 });
}

// ---- messages ----------------------------------------------------------------------------
async function listMessages(ctx) {
  if (!gate(ctx)) return;
  const c = await ownConversation(ctx);
  if (!c) return ctx.notFound('Conversation not found');
  const pageSize = Math.min(100, intId(ctx.query.pageSize) || 30);
  const where = { organization: ctx.state.orgId, conversation: c.id };
  const before = intId(ctx.query.before); // cursor: messages older than this id
  if (before) where.id = { $lt: before };
  const rows = await q(I.UID.message).findMany({ where, populate: { sentBy: true, conversation: true }, orderBy: { id: 'desc' }, limit: pageSize + 1 });
  const hasMore = rows.length > pageSize;
  const page = rows.slice(0, pageSize).reverse(); // oldest first for display
  ctx.body = { data: page.map(I.serializeMessage), meta: { hasMore, nextBefore: hasMore ? page[0]?.id : null } };
}

async function sendMessage(ctx) {
  if (!gate(ctx)) return;
  // Not role-filtered on purpose: an agent racing for a thread someone else just claimed gets a clear 409 from claimForReply.
  const c = intId(ctx.params.id) ? await I.loadConversation(ctx.state.orgId, intId(ctx.params.id)) : null;
  if (!c) return ctx.notFound('Conversation not found');
  const claim = await X.claimForReply({ orgId: ctx.state.orgId, conversationId: c.id, userId: ctx.state.user.id, role: await X.resolveRole(ctx) });
  if (!claim.ok) {
    ctx.status = 409;
    ctx.body = { error: { status: 409, name: 'ConflictError', message: claim.message, details: { assignee: claim.assignee } } };
    return;
  }
  try {
    if (claim.claimed) {
      c.assignee = { id: ctx.state.user.id };
      realtime.publish(ctx.state.orgId, { type: 'conversation.updated', conversation: I.serializeConversation(await I.loadConversation(ctx.state.orgId, c.id)) });
    }
    const msg = await I.queueOutboundMessage({ orgId: ctx.state.orgId, conversation: c, userId: ctx.state.user.id, message: body(ctx) });
    ctx.status = 201;
    ctx.body = { data: I.serializeMessage({ ...msg, conversation: { id: c.id } }) };
  } catch (e) {
    if (e.status === 400) return ctx.badRequest(e.message, { code: e.code });
    if (e.status === 403) return ctx.forbidden(e.message, { code: e.code });
    if (e.status === 422) {
      ctx.status = 422; // C5: WhatsApp 24h window closed, the UI must offer a template
      ctx.body = { error: { status: 422, name: 'UnprocessableEntityError', message: e.message, details: { code: e.code, templateRequired: Boolean(e.templateRequired), expiresAt: e.expiresAt || null } } };
      return;
    }
    throw e;
  }
}

// ---- realtime (SSE) ----------------------------------------------------------------------
async function stream(ctx) {
  if (!gate(ctx)) return;
  const orgId = ctx.state.orgId;
  ctx.respond = false;
  const res = ctx.res;
  ctx.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.writeHead(200);
  res.write(`event: ready\ndata: ${JSON.stringify({ orgId })}\n\n`);
  const unsub = realtime.subscribe(orgId, (ev) => res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`));
  const beat = setInterval(() => res.write(': ping\n\n'), 25000);
  const close = () => {
    clearInterval(beat);
    unsub();
  };
  ctx.req.on('close', close);
  res.on('error', close);
}

module.exports = () => ({
  listChannels, createChannel, getChannel, updateChannel, removeChannel,
  listConversations, getConversation, assignConversation, setConversationStatus, setConversationTags, markRead,
  listMessages, sendMessage, stream,});
