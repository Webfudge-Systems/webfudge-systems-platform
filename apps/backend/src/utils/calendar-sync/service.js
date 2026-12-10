'use strict';

/**
 * G9 calendar sync (SaaS only): connect Google Calendar / Outlook, push Grow meetings out, pull
 * calendar events that involve a lead or contact in, and feed the rep's real busy time into
 * the public booking page (G14). Every query is scoped by organization.
 *
 * Two-way rules:
 *  - Push: a scheduled meeting the user owns (assignedTo or organizer) and that has no calendar event
 *    yet becomes one; later changes (title, time, location, cancel) update or delete it.
 *  - Pull: a calendar event is stored as a Grow meeting only when an attendee's address belongs to a
 *    lead or contact of the same org. Everything else on the calendar is ignored.
 *  - `syncHash` on the link row is the content both sides last agreed on. A side that differs from
 *    it has changed; if both changed, the calendar wins (it is pulled first).
 */
const crypto = require('node:crypto');
const { encryptCredentials, decryptCredentials } = require('../connect-crypto');
const { ProviderError } = require('../email-sync/providers');
const { loadAddressIndex } = require('../email-sync/service');
const { normalizeEmail } = require('../crm-dedupe');
const { getAdapter } = require('./providers');

const ACCOUNT_UID = 'api::crm-calendar.crm-calendar-account';
const EVENT_UID = 'api::crm-calendar.crm-calendar-event';
const MEETING_UID = 'api::meeting.meeting';
const ACTIVITY_UID = 'api::crm-activity.crm-activity';
const LEAD_UID = 'api::lead-company.lead-company';

const DAY = 24 * 3600 * 1000;
const PAST_DAYS = 1;
const FUTURE_DAYS = 90;
const MAX_PUSH_PER_RUN = 100;
const REFRESH_SKEW_MS = 60 * 1000;

class CalendarError extends Error {
  constructor(message, { status = 400, code = 'CALENDAR_ERROR' } = {}) {
    super(message);
    this.name = 'CalendarError';
    this.status = status;
    this.code = code;
  }
}

const relId = (v) => (v == null ? null : typeof v === 'object' ? v.id ?? null : v);
const iso = (v) => (v ? new Date(v).toISOString() : null);

function publicAccount(a) {
  if (!a) return null;
  return {
    id: a.id, provider: a.provider, email: a.email, status: a.status,
    pushMeetings: a.pushMeetings !== false, checkBusy: a.checkBusy !== false,
    lastSyncAt: a.lastSyncAt || null, lastError: a.lastError || null, lastErrorAt: a.lastErrorAt || null,
    eventsPulled: a.eventsPulled || 0, eventsPushed: a.eventsPushed || 0,
  };
}

/** What both sides must agree on. Cancelled/no-show meetings and cancelled events hash the same way. */
function contentHash({ title, start, end, cancelled, location }) {
  return crypto.createHash('sha1').update(JSON.stringify([String(title || '').trim(), iso(start), iso(end), Boolean(cancelled), String(location || '').trim()])).digest('hex');
}
const meetingHash = (m) => contentHash({ title: m.title, start: m.startTime, end: m.endTime || m.startTime, cancelled: ['cancelled', 'no_show'].includes(m.status), location: m.location });
const eventHash = (e) => contentHash({ title: e.title, start: e.start, end: e.end, cancelled: e.status === 'cancelled', location: e.location || e.joinUrl });

// ─── Accounts ───────────────────────────────────────────────────────────────

const listAccounts = (strapi, { orgId, userId }) =>
  strapi.entityService.findMany(ACCOUNT_UID, { filters: { organization: orgId, user: userId }, sort: { createdAt: 'ASC' }, limit: 10 });

async function activeAccount(strapi, { orgId, userId, accountId }) {
  const filters = { organization: orgId, user: userId, status: 'active' };
  if (accountId) filters.id = accountId;
  const [a] = await strapi.entityService.findMany(ACCOUNT_UID, { filters, sort: { createdAt: 'ASC' }, limit: 1 });
  return a || null;
}

async function saveAccount(strapi, { orgId, userId, provider, tokens }) {
  if (!tokens.refreshToken) throw new CalendarError('The provider did not return a refresh token. Remove the app from your account permissions and connect again.', { code: 'NO_REFRESH_TOKEN' });
  const data = {
    organization: orgId, user: userId, provider, email: tokens.email,
    credentialsEnc: encryptCredentials({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken }),
    tokenExpiresAt: tokens.expiresAt, status: 'active', lastError: null, lastErrorAt: null, syncCursor: null,
  };
  const [existing] = await strapi.entityService.findMany(ACCOUNT_UID, { filters: { organization: orgId, user: userId, provider }, limit: 1 });
  if (existing) return strapi.entityService.update(ACCOUNT_UID, existing.id, { data });
  return strapi.entityService.create(ACCOUNT_UID, { data });
}

async function updateSettings(strapi, { orgId, userId, accountId, pushMeetings, checkBusy }) {
  const [a] = await strapi.entityService.findMany(ACCOUNT_UID, { filters: { id: accountId, organization: orgId, user: userId }, limit: 1 });
  if (!a) return null;
  const data = {};
  if (typeof pushMeetings === 'boolean') data.pushMeetings = pushMeetings;
  if (typeof checkBusy === 'boolean') data.checkBusy = checkBusy;
  return strapi.entityService.update(ACCOUNT_UID, a.id, { data });
}

/** Disconnect: forget tokens and the links. Events already on the calendar stay there. */
async function disconnectAccount(strapi, { orgId, userId, accountId }) {
  const [a] = await strapi.entityService.findMany(ACCOUNT_UID, { filters: { id: accountId, organization: orgId, user: userId }, limit: 1 });
  if (!a) return false;
  const links = await strapi.entityService.findMany(EVENT_UID, { filters: { account: a.id }, fields: ['id'], limit: 10000 });
  for (const l of links) await strapi.entityService.delete(EVENT_UID, l.id);
  await strapi.entityService.delete(ACCOUNT_UID, a.id);
  return true;
}

async function markAccountError(strapi, account, err, { reconnect = false } = {}) {
  await strapi.entityService.update(ACCOUNT_UID, account.id, {
    data: { ...(reconnect ? { status: 'reconnect' } : {}), lastError: String(err.message || err).slice(0, 500), lastErrorAt: new Date().toISOString() },
  });
}

async function freshAccessToken(strapi, account, { adapter, now = Date.now } = {}) {
  const creds = decryptCredentials(account.credentialsEnc);
  const exp = account.tokenExpiresAt ? new Date(account.tokenExpiresAt).getTime() : 0;
  if (creds.accessToken && exp - now() > REFRESH_SKEW_MS) return creds.accessToken;
  try {
    const t = await adapter.refresh({ refreshToken: creds.refreshToken });
    await strapi.entityService.update(ACCOUNT_UID, account.id, {
      data: { credentialsEnc: encryptCredentials({ accessToken: t.accessToken, refreshToken: t.refreshToken || creds.refreshToken }), tokenExpiresAt: t.expiresAt },
    });
    return t.accessToken;
  } catch (err) {
    if (err instanceof ProviderError && err.authError) {
      await markAccountError(strapi, account, new Error('The calendar login expired or was revoked. Reconnect your calendar.'), { reconnect: true });
      throw new CalendarError('Your calendar needs to be reconnected.', { status: 409, code: 'CALENDAR_RECONNECT' });
    }
    throw err;
  }
}

// One sync per account at a time on this instance (cron + "Sync now" must not create duplicate events).
const locks = new Map();
async function withLock(key, fn) {
  const prev = locks.get(key) || Promise.resolve();
  let release;
  const mine = new Promise((r) => (release = r));
  locks.set(key, prev.then(() => mine));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === mine) locks.delete(key);
  }
}

// ─── Meeting <-> event mapping ──────────────────────────────────────────────

function attendeeEmails(meeting, accountEmail) {
  const me = normalizeEmail(accountEmail);
  const out = new Set();
  for (const a of Array.isArray(meeting.attendeesMeta) ? meeting.attendeesMeta : []) {
    const e = normalizeEmail(a?.email);
    if (e && e !== me) out.add(e);
  }
  return [...out].slice(0, 20);
}

function meetingToEvent(meeting, account, { addVideoLink = false, notify = false } = {}) {
  return {
    title: meeting.title,
    description: meeting.agenda || '',
    location: meeting.location || '',
    start: iso(meeting.startTime),
    end: iso(meeting.endTime || new Date(new Date(meeting.startTime).getTime() + 30 * 60000)),
    attendees: attendeeEmails(meeting, account.email),
    addVideoLink,
    notify,
  };
}

const linkFor = async (strapi, accountId, meetingId) =>
  (await strapi.entityService.findMany(EVENT_UID, { filters: { account: accountId, meeting: meetingId }, limit: 1 }))[0] || null;

async function logMeetingActivity(strapi, { orgId, userId, meeting, leadId, summary, kind }) {
  if (!leadId) return;
  try {
    await strapi.entityService.create(ACTIVITY_UID, {
      data: { organization: orgId, actor: userId || null, action: 'create', subjectType: 'meeting', subjectId: meeting.id, leadCompany: leadId, summary: String(summary).slice(0, 500), meta: { kind, meetingId: meeting.id } },
    });
  } catch (e) {
    strapi.log.warn(`[calendar-sync] activity log failed: ${e?.message || e}`);
  }
}

// ─── Pull ────────────────────────────────────────────────────────────────────

async function pullEvents(strapi, account, { orgId, userId, adapter, accessToken, now }) {
  const from = new Date(now() - PAST_DAYS * DAY);
  const to = new Date(now() + FUTURE_DAYS * DAY);
  const r = await adapter.listEvents({ accessToken, from, to, cursor: account.syncCursor || null });
  const index = await loadAddressIndex(strapi, orgId);
  const mine = normalizeEmail(account.email);
  let pulled = 0;

  const links = await strapi.entityService.findMany(EVENT_UID, { filters: { account: account.id }, populate: { meeting: true }, limit: 10000 });
  const byExternal = new Map(links.map((l) => [l.externalId, l]));
  const seen = new Set();

  for (const ev of r.events || []) {
    seen.add(ev.id);
    const link = byExternal.get(ev.id);
    if (link) {
      const meeting = link.meeting;
      if (!meeting) continue;
      const remote = eventHash(ev);
      if (remote === link.syncHash) continue; // calendar unchanged since the last sync
      const patch = {};
      if (ev.status === 'cancelled') {
        if (meeting.status !== 'cancelled') patch.status = 'cancelled';
      } else {
        patch.title = String(ev.title).slice(0, 250);
        if (ev.start) patch.startTime = ev.start;
        if (ev.end) patch.endTime = ev.end;
        patch.location = ev.location || ev.joinUrl || meeting.location || null;
        if (meeting.status === 'cancelled') patch.status = 'scheduled';
      }
      const updated = await strapi.entityService.update(MEETING_UID, meeting.id, { data: patch });
      await strapi.entityService.update(EVENT_UID, link.id, { data: { syncHash: meetingHash({ ...meeting, ...updated }), lastSyncedAt: new Date(now()).toISOString(), remoteGone: ev.status === 'cancelled' } });
      pulled += 1;
      continue;
    }
    if (ev.status === 'cancelled' || !ev.start || !ev.end) continue;
    let target = null;
    for (const addr of ev.attendees || []) {
      const key = normalizeEmail(addr);
      if (key && key !== mine && index.get(key)) { target = index.get(key); break; }
    }
    if (!target || (!target.leadCompanyId && !target.contactId)) continue; // not about a CRM record: ignored on purpose
    const meeting = await strapi.entityService.create(MEETING_UID, {
      data: {
        title: String(ev.title).slice(0, 250), startTime: ev.start, endTime: ev.end, meetingType: 'other', status: 'scheduled',
        location: ev.location || ev.joinUrl || null, isVirtual: Boolean(ev.joinUrl) || !ev.location || /^https?:/i.test(ev.location),
        agenda: ev.description ? String(ev.description).slice(0, 2000) : null, visibility: 'team',
        attendeesMeta: (ev.attendees || []).map((email) => ({ email, source: 'calendar' })),
        organizer: userId, assignedTo: userId, leadCompany: target.leadCompanyId || null, contact: target.contactId || null, organization: orgId,
      },
    });
    await strapi.entityService.create(EVENT_UID, {
      data: { organization: orgId, account: account.id, meeting: meeting.id, externalId: ev.id, joinUrl: ev.joinUrl || null, syncHash: eventHash(ev), origin: 'calendar', lastSyncedAt: new Date(now()).toISOString() },
    });
    await logMeetingActivity(strapi, { orgId, userId, meeting, leadId: target.leadCompanyId, summary: `Meeting added from ${account.provider === 'google' ? 'Google Calendar' : 'Outlook'}: ${meeting.title}`, kind: 'meeting_synced_in' });
    pulled += 1;
  }

  // Outlook has no change feed: a mapped, still-future meeting that vanished from the full window was deleted there.
  if (r.fullWindow && (r.events || []).length < 250) {
    for (const link of links) {
      const m = link.meeting;
      if (!m || link.remoteGone || seen.has(link.externalId)) continue;
      const start = new Date(m.startTime).getTime();
      if (start < from.getTime() || start > to.getTime() || m.status === 'cancelled') continue;
      await strapi.entityService.update(MEETING_UID, m.id, { data: { status: 'cancelled' } });
      await strapi.entityService.update(EVENT_UID, link.id, { data: { remoteGone: true, syncHash: meetingHash({ ...m, status: 'cancelled' }), lastSyncedAt: new Date(now()).toISOString() } });
      pulled += 1;
    }
  }
  return { pulled, cursor: r.cursor || account.syncCursor || null };
}

// ─── Push ────────────────────────────────────────────────────────────────────

async function pushMeetings(strapi, account, { orgId, userId, adapter, accessToken, now }) {
  const from = new Date(now() - PAST_DAYS * DAY).toISOString();
  const to = new Date(now() + FUTURE_DAYS * DAY).toISOString();
  const meetings = await strapi.entityService.findMany(MEETING_UID, {
    filters: {
      organization: orgId, startTime: { $gte: from, $lte: to }, status: { $in: ['scheduled', 'cancelled'] },
      $or: [{ assignedTo: { id: userId } }, { organizer: { id: userId } }],
    },
    sort: [{ startTime: 'asc' }],
    limit: 500,
  });
  let pushed = 0;
  for (const m of meetings) {
    if (pushed >= MAX_PUSH_PER_RUN) break;
    const mine = await linkFor(strapi, account.id, m.id);
    const hash = meetingHash(m);
    if (!mine) {
      if (m.status !== 'scheduled' || !m.endTime) continue;
      // Already on another of this user's calendars (e.g. pulled in from it): do not copy it across.
      const elsewhere = await strapi.entityService.findMany(EVENT_UID, { filters: { organization: orgId, meeting: m.id }, fields: ['id'], limit: 1 });
      if (elsewhere.length) continue;
      const out = await adapter.createEvent({ accessToken, event: meetingToEvent(m, account) });
      await strapi.entityService.create(EVENT_UID, { data: { organization: orgId, account: account.id, meeting: m.id, externalId: out.externalId, joinUrl: out.joinUrl || null, syncHash: hash, origin: 'crm', lastSyncedAt: new Date(now()).toISOString() } });
      pushed += 1;
      continue;
    }
    if (mine.remoteGone || mine.syncHash === hash) continue;
    if (m.status !== 'scheduled') {
      await adapter.deleteEvent({ accessToken, externalId: mine.externalId });
      await strapi.entityService.update(EVENT_UID, mine.id, { data: { remoteGone: true, syncHash: hash, lastSyncedAt: new Date(now()).toISOString() } });
    } else {
      const out = await adapter.updateEvent({ accessToken, externalId: mine.externalId, event: meetingToEvent(m, account) });
      await strapi.entityService.update(EVENT_UID, mine.id, { data: { syncHash: hash, joinUrl: out?.joinUrl || mine.joinUrl || null, lastSyncedAt: new Date(now()).toISOString() } });
    }
    pushed += 1;
  }
  return { pushed };
}

/**
 * One two-way pass for one account. Safe to run repeatedly.
 * @returns {{ pulled: number, pushed: number }}
 */
async function syncAccount(strapi, account, { adapter = getAdapter(account.provider), now = Date.now } = {}) {
  const orgId = relId(account.organization) ?? account.organization;
  const userId = relId(account.user) ?? account.user;
  return withLock(`acct:${account.id}`, async () => {
    try {
      const accessToken = await freshAccessToken(strapi, account, { adapter, now });
      const pull = await pullEvents(strapi, account, { orgId, userId, adapter, accessToken, now });
      const push = account.pushMeetings === false ? { pushed: 0 } : await pushMeetings(strapi, account, { orgId, userId, adapter, accessToken, now });
      await strapi.entityService.update(ACCOUNT_UID, account.id, {
        data: {
          syncCursor: pull.cursor, lastSyncAt: new Date(now()).toISOString(), lastError: null, lastErrorAt: null,
          eventsPulled: (account.eventsPulled || 0) + pull.pulled, eventsPushed: (account.eventsPushed || 0) + push.pushed,
        },
      });
      return { pulled: pull.pulled, pushed: push.pushed };
    } catch (err) {
      if (err instanceof CalendarError) throw err;
      if (err instanceof ProviderError && err.authError) {
        await markAccountError(strapi, account, new Error('The calendar login expired or was revoked. Reconnect your calendar.'), { reconnect: true });
        throw new CalendarError('Your calendar needs to be reconnected.', { status: 409, code: 'CALENDAR_RECONNECT' });
      }
      await markAccountError(strapi, account, err);
      throw err;
    }
  });
}

async function syncAll(strapi, { limit = 500, now = Date.now } = {}) {
  const accounts = await strapi.entityService.findMany(ACCOUNT_UID, { filters: { status: 'active' }, populate: { organization: { fields: ['id'] }, user: { fields: ['id'] } }, limit });
  const out = { accounts: accounts.length, pulled: 0, pushed: 0, failed: 0 };
  for (const a of accounts) {
    try {
      const r = await syncAccount(strapi, a, { now });
      out.pulled += r.pulled;
      out.pushed += r.pushed;
    } catch (err) {
      out.failed += 1;
      strapi.log.warn(`[calendar-sync] account ${a.id} failed: ${err.message}`);
    }
  }
  return out;
}

// ─── Booking page integration (G14) ──────────────────────────────────────────

/**
 * The rep's busy intervals from every connected calendar that has "block my busy time" on.
 * A provider failure never blocks booking: that calendar is skipped (and flagged if its login died).
 */
async function busyIntervals(strapi, { orgId, userId, from, to, now = Date.now }) {
  const accounts = await strapi.entityService.findMany(ACCOUNT_UID, { filters: { organization: orgId, user: userId, status: 'active', checkBusy: true }, limit: 5 });
  const out = [];
  for (const a of accounts) {
    try {
      const adapter = getAdapter(a.provider);
      const accessToken = await freshAccessToken(strapi, a, { adapter, now });
      out.push(...(await adapter.freeBusy({ accessToken, from, to })));
    } catch (err) {
      strapi.log.warn(`[calendar-sync] busy lookup failed for account ${a.id}: ${err.message}`);
    }
  }
  return out.filter((b) => b.start && b.end);
}

/**
 * Puts a booking on the rep's calendar and invites the booker. Never throws: the meeting already exists in Grow.
 * @returns {{ pushed: boolean, joinUrl?: string, provider?: string }}
 */
async function pushBookedMeeting(strapi, { meeting, orgId, userId, attendeeEmail, addVideoLink = false, now = Date.now }) {
  try {
    const account = await activeAccount(strapi, { orgId, userId });
    if (!account) return { pushed: false };
    const adapter = getAdapter(account.provider);
    const accessToken = await freshAccessToken(strapi, account, { adapter, now });
    const ev = meetingToEvent({ ...meeting, attendeesMeta: [...(meeting.attendeesMeta || []), { email: attendeeEmail }] }, account, { addVideoLink, notify: true });
    const out = await adapter.createEvent({ accessToken, event: ev });
    let final = meeting;
    if (out.joinUrl && !meeting.location) final = await strapi.entityService.update(MEETING_UID, meeting.id, { data: { location: out.joinUrl, isVirtual: true } });
    await strapi.entityService.create(EVENT_UID, {
      data: { organization: orgId, account: account.id, meeting: meeting.id, externalId: out.externalId, joinUrl: out.joinUrl || null, syncHash: meetingHash({ ...meeting, ...final }), origin: 'booking', lastSyncedAt: new Date(now()).toISOString() },
    });
    return { pushed: true, joinUrl: out.joinUrl || null, provider: account.provider };
  } catch (err) {
    strapi.log.warn(`[calendar-sync] could not put booking ${meeting?.id} on the calendar: ${err.message}`);
    return { pushed: false };
  }
}

// ─── Timeline ────────────────────────────────────────────────────────────────

/** Meetings on a lead / contact / deal, each marked with the calendar it is synced to (if any). */
async function timeline(strapi, { orgId, leadCompanyId, contactId, dealId }) {
  const filters = { organization: orgId };
  if (leadCompanyId) filters.leadCompany = { id: leadCompanyId };
  else if (contactId) filters.contact = { id: contactId };
  else if (dealId) filters.deal = { id: dealId };
  else return [];
  const meetings = await strapi.entityService.findMany(MEETING_UID, {
    filters, sort: [{ startTime: 'desc' }], limit: 100,
    fields: ['id', 'title', 'startTime', 'endTime', 'status', 'location', 'meetingType', 'isVirtual'],
    populate: { assignedTo: { fields: ['id', 'username', 'firstName', 'lastName'] } },
  });
  if (!meetings.length) return [];
  const links = await strapi.entityService.findMany(EVENT_UID, { filters: { organization: orgId, meeting: { id: { $in: meetings.map((m) => m.id) } } }, populate: { account: { fields: ['id', 'provider'] }, meeting: { fields: ['id'] } }, limit: 500 });
  const byMeeting = new Map(links.map((l) => [l.meeting?.id, l]));
  return meetings.map((m) => {
    const l = byMeeting.get(m.id);
    const who = m.assignedTo;
    return {
      id: m.id, title: m.title, startTime: m.startTime, endTime: m.endTime, status: m.status, location: m.location || '', meetingType: m.meetingType,
      host: who ? [who.firstName, who.lastName].filter(Boolean).join(' ') || who.username : '',
      calendar: l ? { provider: l.account?.provider || null, origin: l.origin, joinUrl: l.joinUrl || null, syncedAt: l.lastSyncedAt || null, removed: Boolean(l.remoteGone) } : null,
    };
  });
}

/** Lead of a record the caller may touch (org-scoped), for the timeline route. */
async function ownedLead(strapi, orgId, id) {
  const [row] = await strapi.entityService.findMany(LEAD_UID, { filters: { id, organization: orgId }, fields: ['id'], limit: 1 });
  return row || null;
}

module.exports = {
  ACCOUNT_UID, EVENT_UID, CalendarError, publicAccount, meetingHash, eventHash,
  listAccounts, activeAccount, saveAccount, updateSettings, disconnectAccount, freshAccessToken,
  syncAccount, syncAll, busyIntervals, pushBookedMeeting, timeline, ownedLead,
};
