'use strict';

/**
 * Connect inbox (C6): SLA timers, round-robin auto-assign, reply claim (no double replies), presence
 * (viewing / typing), canned replies, internal notes, unread counts, side-panel context.
 * Every query carries the organization id. Builds on connect-inbox.js (C2); no provider is called.
 */
const { connectRoleFor } = require('./connect-roles');
const realtime = require('./connect-realtime');

const UID = {
  conversation: 'api::connect.conversation',
  message: 'api::connect.message',
  note: 'api::connect.note',
  canned: 'api::connect.canned-reply',
  member: 'api::organization-user.organization-user',
  org: 'api::organization.organization',
  setting: 'api::crm-org-setting.crm-org-setting',
  deal: 'api::deal.deal',
  contact: 'api::contact.contact',
};
const q = (uid) => strapi.db.query(uid);
const SETTING_KEY = 'connect_inbox';

const DEFAULT_SETTINGS = {
  autoAssign: false,
  /** Optional pool of user ids for round-robin; empty = every active member. */
  pool: [],
  lastAssignedUserId: null,
  firstResponseMinutes: 15,
  resolutionMinutes: 480,
};

// ---- settings (stored in the existing per-org settings table) ----------------------------
async function getSettings(orgId) {
  const row = await q(UID.setting).findOne({ where: { organization: orgId, key: SETTING_KEY } });
  return { ...DEFAULT_SETTINGS, ...(row?.value && typeof row.value === 'object' ? row.value : {}) };
}
async function saveSettings(orgId, patch) {
  const cur = await getSettings(orgId);
  const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 1 ? Math.min(Math.round(Number(v)), 60 * 24 * 30) : d);
  const next = { ...cur };
  if (patch.autoAssign !== undefined) next.autoAssign = Boolean(patch.autoAssign);
  if (patch.pool !== undefined) next.pool = (Array.isArray(patch.pool) ? patch.pool : []).map(Number).filter((n) => n > 0);
  if (patch.firstResponseMinutes !== undefined) next.firstResponseMinutes = num(patch.firstResponseMinutes, cur.firstResponseMinutes);
  if (patch.resolutionMinutes !== undefined) next.resolutionMinutes = num(patch.resolutionMinutes, cur.resolutionMinutes);
  const row = await q(UID.setting).findOne({ where: { organization: orgId, key: SETTING_KEY } });
  if (row) await q(UID.setting).update({ where: { id: row.id }, data: { value: next } });
  else await q(UID.setting).create({ data: { key: SETTING_KEY, value: next, organization: orgId } });
  return next;
}

// ---- SLA (pure) ---------------------------------------------------------------------------
const DUE_SOON_MS = 5 * 60 * 1000;
function slaTimer(dueAt, doneAt, now) {
  if (!dueAt) return { dueAt: null, state: 'none' };
  const due = new Date(dueAt).getTime();
  if (doneAt) return { dueAt, state: new Date(doneAt).getTime() <= due ? 'met' : 'breached' };
  if (now.getTime() > due) return { dueAt, state: 'breached' };
  return { dueAt, state: due - now.getTime() <= DUE_SOON_MS ? 'due_soon' : 'ok' };
}
/** Breach flags are computed here (server side) on every read, so no timer job can drift. */
function slaView(conv, now = new Date()) {
  const firstResponse = slaTimer(conv.firstResponseDueAt, conv.firstRespondedAt, now);
  const resolution = slaTimer(conv.resolutionDueAt, conv.resolvedAt, now);
  return { firstResponse, resolution, breached: firstResponse.state === 'breached' || resolution.state === 'breached' };
}

// ---- round robin (pure + db) ---------------------------------------------------------------
function pickRoundRobin(userIds, lastId) {
  const ids = [...new Set(userIds)].sort((a, b) => a - b);
  if (!ids.length) return null;
  return ids.find((id) => id > (lastId || 0)) ?? ids[0];
}

// tiny keyed mutex (single instance, same approach as C2's ingestion locks)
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

async function activeMemberIds(orgId) {
  const rows = await q(UID.member).findMany({ where: { organization: orgId, isActive: true }, populate: { user: true }, limit: 1000 });
  return rows.map((r) => r.user?.id).filter(Boolean);
}

/** SLA due dates + optional round-robin assignment for a freshly created conversation. */
async function onNewConversation(orgId, conv) {
  const s = await getSettings(orgId);
  const base = new Date(conv.createdAt || Date.now()).getTime();
  const data = {
    firstResponseDueAt: new Date(base + s.firstResponseMinutes * 60000),
    resolutionDueAt: new Date(base + s.resolutionMinutes * 60000),
  };
  data.slaDueAt = data.firstResponseDueAt;
  if (s.autoAssign) {
    const assignee = await withLock(`rr:${orgId}`, async () => {
      const fresh = await getSettings(orgId);
      const members = await activeMemberIds(orgId);
      const pool = fresh.pool.length ? fresh.pool.filter((id) => members.includes(id)) : members;
      const pick = pickRoundRobin(pool, fresh.lastAssignedUserId);
      if (pick) await saveSettingsRaw(orgId, { lastAssignedUserId: pick });
      return pick;
    });
    if (assignee) data.assignee = assignee;
  }
  return q(UID.conversation).update({ where: { id: conv.id }, data });
}
async function saveSettingsRaw(orgId, patch) {
  const row = await q(UID.setting).findOne({ where: { organization: orgId, key: SETTING_KEY } });
  const value = { ...DEFAULT_SETTINGS, ...(row?.value || {}), ...patch };
  if (row) await q(UID.setting).update({ where: { id: row.id }, data: { value } });
  else await q(UID.setting).create({ data: { key: SETTING_KEY, value, organization: orgId } });
}

// ---- roles + visibility ----------------------------------------------------------------------
async function resolveRole(ctx) {
  const org = await q(UID.org).findOne({ where: { id: ctx.state.orgId }, populate: { owner: true } });
  const isOwner = org?.owner?.id != null && Number(org.owner.id) === Number(ctx.state.user.id);
  return connectRoleFor(ctx.state.orgRoleDetails || { name: ctx.state.orgRole, code: ctx.state.orgRoleCode }, { isOwner });
}
const isPrivileged = (role) => role !== 'agent';
/** Agents see their own and unassigned conversations; Manager/Admin/Owner see all. */
function canSee(role, userId, conv) {
  if (isPrivileged(role)) return true;
  const a = conv.assignee?.id ?? conv.assignee ?? null;
  return a == null || Number(a) === Number(userId);
}

// ---- reply claim: three agents on one number never double-reply -------------------------------
/**
 * Called before a reply is queued. Unassigned -> the first sender atomically claims the conversation;
 * assigned to someone else -> refused (409) unless the sender is Manager+.
 * @returns {Promise<{ok: true, claimed: boolean} | {ok: false, status: number, message: string, assignee: object}>}
 */
async function claimForReply({ orgId, conversationId, userId, role }) {
  return withLock(`claim:${orgId}:${conversationId}`, async () => {
    const conv = await q(UID.conversation).findOne({ where: { id: conversationId, organization: orgId }, populate: { assignee: true } });
    const a = conv?.assignee;
    if (!a) {
      await q(UID.conversation).update({ where: { id: conversationId }, data: { assignee: userId } });
      return { ok: true, claimed: true };
    }
    if (Number(a.id) === Number(userId) || isPrivileged(role)) return { ok: true, claimed: false };
    return { ok: false, status: 409, message: `Already being handled by ${[a.firstName, a.lastName].filter(Boolean).join(' ') || a.username}`, assignee: { id: a.id, firstName: a.firstName, lastName: a.lastName, username: a.username } };
  });
}

// ---- presence (viewing / typing) --------------------------------------------------------------
const presence = new Map(); // `${org}:${conv}` -> Map(userId -> {mode, name, until})
const TTL = { viewing: 30000, typing: 6000 };
function livePresence(key, now = Date.now()) {
  const m = presence.get(key);
  if (!m) return [];
  const out = [];
  for (const [uid, p] of m) {
    if (p.until <= now) m.delete(uid);
    else out.push({ userId: uid, name: p.name, mode: p.mode });
  }
  if (!m.size) presence.delete(key);
  return out;
}
/** mode: 'viewing' | 'typing' | 'left' */
function setPresence(orgId, conversationId, user, mode) {
  const key = `${orgId}:${conversationId}`;
  const m = presence.get(key) || new Map();
  if (mode === 'left') m.delete(user.id);
  else if (TTL[mode]) m.set(user.id, { mode, name: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username, until: Date.now() + TTL[mode] });
  else throw Object.assign(new Error('mode must be viewing, typing or left'), { status: 400 });
  if (m.size) presence.set(key, m);
  else presence.delete(key);
  const users = livePresence(key);
  realtime.publish(orgId, { type: 'presence.updated', conversationId, users });
  return users;
}
const getPresence = (orgId, conversationId) => livePresence(`${orgId}:${conversationId}`);

// ---- canned replies ----------------------------------------------------------------------------
const SHORTCUT_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const normShortcut = (s) => String(s || '').trim().replace(/^\//, '').toLowerCase();
/** {{contact.name}} {{contact.firstName}} {{contact.phone}} {{agent.name}} {{agent.firstName}}; unknown variables are left visible. */
function renderCanned(body, { contact, agent } = {}) {
  const v = {
    'contact.name': [contact?.firstName, contact?.lastName && contact.lastName !== '-' ? contact.lastName : ''].filter(Boolean).join(' '),
    'contact.firstName': contact?.firstName || '',
    'contact.phone': contact?.phone || '',
    'contact.email': contact?.email || '',
    'agent.name': [agent?.firstName, agent?.lastName].filter(Boolean).join(' ') || agent?.username || '',
    'agent.firstName': agent?.firstName || agent?.username || '',
  };
  return String(body || '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k) => (k in v ? v[k] : m));
}

// ---- unread + counts ------------------------------------------------------------------------------
async function counts(orgId, userId, role) {
  const rows = await q(UID.conversation).findMany({ where: { organization: orgId, status: { $in: ['open', 'pending'] } }, populate: { assignee: true }, limit: 5000 });
  const visible = rows.filter((c) => canSee(role, userId, c));
  const sum = (arr) => arr.reduce((n, c) => n + (c.unreadCount || 0), 0);
  const mine = visible.filter((c) => c.assignee?.id === userId);
  const unassigned = visible.filter((c) => !c.assignee);
  const now = new Date();
  return {
    all: { conversations: visible.length, unread: sum(visible) },
    mine: { conversations: mine.length, unread: sum(mine) },
    unassigned: { conversations: unassigned.length, unread: sum(unassigned) },
    breached: visible.filter((c) => slaView(c, now).breached).length,
  };
}

module.exports = {
  UID, DEFAULT_SETTINGS, getSettings, saveSettings, slaView, slaTimer, pickRoundRobin, onNewConversation, withLock,
  resolveRole, isPrivileged, canSee, claimForReply, setPresence, getPresence, SHORTCUT_RE, normShortcut, renderCanned, counts, activeMemberIds,
};
