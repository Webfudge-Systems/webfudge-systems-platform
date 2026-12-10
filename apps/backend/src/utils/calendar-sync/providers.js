'use strict';

/**
 * Calendar adapters (Google Calendar API, Microsoft Graph). Same OAuth client as G9 email
 * (GOOGLE_* / MS_*), separate consent for the calendar scopes. An adapter is:
 *   authUrl({ state })                                         → URL the user is sent to
 *   exchangeCode({ code })                                     → { accessToken, refreshToken, expiresAt, email }
 *   refresh({ refreshToken })                                  → { accessToken, refreshToken?, expiresAt }
 *   freeBusy({ accessToken, from, to })                        → [{ start, end }] ISO, busy only
 *   listEvents({ accessToken, from, to, cursor })              → { events: [NormalizedEvent], cursor, fullWindow }
 *   createEvent({ accessToken, event })                        → { externalId, joinUrl }
 *   updateEvent({ accessToken, externalId, event })            → { externalId, joinUrl }
 *   deleteEvent({ accessToken, externalId })                   → void (404 = already gone)
 * event (outgoing)    = { title, description, location, start, end, attendees[], addVideoLink, notify }
 * NormalizedEvent     = { id, title, description, location, start, end, status: 'confirmed'|'cancelled',
 *                         attendees[], organizerEmail, updatedAt, joinUrl }
 * `fullWindow: true` means the list is the complete window (Outlook has no change feed), so mapped
 * events missing from it were deleted remotely.
 *
 * `getAdapter` is the only place the rest of the code reaches a provider; tests swap in a mock with
 * `setAdapter`, so nothing in a test run ever calls Google or Microsoft.
 */
const { emailConfig } = require('../email-sync/config');
const { ProviderError, call, form, bearer, expiresAtFrom } = require('../email-sync/providers');

const GOOGLE_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.freebusy',
];
const MS_SCOPES = ['offline_access', 'User.Read', 'Calendars.ReadWrite'];

const redirectUri = (cfg, provider) => (cfg.publicUrl ? `${cfg.publicUrl}/api/crm-calendar/oauth/callback/${provider}` : '');
const addrOf = (s) => String(s || '').trim().toLowerCase();
const GOOGLE_EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

// ─── Google Calendar ─────────────────────────────────────────────────────────

function googleCalendarAdapter({ fetchImpl = globalThis.fetch, cfg = emailConfig(), now = Date.now } = {}) {
  const g = cfg.google;
  const token = (extra) =>
    call(fetchImpl, 'https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ client_id: g.clientId, client_secret: g.clientSecret, ...extra }),
    });
  const toBody = (e) => ({
    summary: e.title,
    description: e.description || undefined,
    location: e.location || undefined,
    start: { dateTime: new Date(e.start).toISOString() },
    end: { dateTime: new Date(e.end).toISOString() },
    attendees: (e.attendees || []).map((email) => ({ email })),
    ...(e.addVideoLink ? { conferenceData: { createRequest: { requestId: `grow-${now()}-${Math.random().toString(36).slice(2, 8)}`, conferenceSolutionKey: { type: 'hangoutsMeet' } } } } : {}),
  });
  const qs = (e) => `?conferenceDataVersion=1&sendUpdates=${e.notify ? 'all' : 'none'}`;
  const out = (r) => ({ externalId: r.id, joinUrl: r.hangoutLink || r.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri || null });
  return {
    provider: 'google',
    authUrl({ state }) {
      return `https://accounts.google.com/o/oauth2/v2/auth?${form({
        client_id: g.clientId, redirect_uri: redirectUri(cfg, 'google'), response_type: 'code', scope: GOOGLE_SCOPES.join(' '),
        access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
      })}`;
    },
    async exchangeCode({ code }) {
      const t = await token({ code, grant_type: 'authorization_code', redirect_uri: redirectUri(cfg, 'google') });
      const me = await call(fetchImpl, 'https://openidconnect.googleapis.com/v1/userinfo', { headers: bearer(t.access_token) });
      return { accessToken: t.access_token, refreshToken: t.refresh_token || null, expiresAt: expiresAtFrom(t.expires_in, now), email: addrOf(me.email) };
    },
    async refresh({ refreshToken }) {
      const t = await token({ refresh_token: refreshToken, grant_type: 'refresh_token' });
      return { accessToken: t.access_token, refreshToken: t.refresh_token || refreshToken, expiresAt: expiresAtFrom(t.expires_in, now) };
    },
    async freeBusy({ accessToken, from, to }) {
      const r = await call(fetchImpl, 'https://www.googleapis.com/calendar/v3/freeBusy', {
        method: 'POST',
        headers: { ...bearer(accessToken), 'Content-Type': 'application/json' },
        body: JSON.stringify({ timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), items: [{ id: 'primary' }] }),
      });
      return (r?.calendars?.primary?.busy || []).map((b) => ({ start: new Date(b.start).toISOString(), end: new Date(b.end).toISOString() }));
    },
    async listEvents({ accessToken, from, to, cursor }) {
      const startedAt = new Date(now()).toISOString();
      const params = { singleEvents: 'true', showDeleted: 'true', maxResults: 250, timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), ...(cursor ? { updatedMin: cursor } : {}) };
      const events = [];
      let pageToken = null;
      for (let page = 0; page < 5; page += 1) {
        const r = await call(fetchImpl, `${GOOGLE_EVENTS}?${form({ ...params, pageToken })}`, { headers: bearer(accessToken) });
        for (const e of r?.items || []) {
          if (!e.start?.dateTime && e.status !== 'cancelled') continue; // all-day events are not meetings
          events.push({
            id: e.id,
            title: e.summary || '(no title)',
            description: e.description || '',
            location: e.location || '',
            start: e.start?.dateTime ? new Date(e.start.dateTime).toISOString() : null,
            end: e.end?.dateTime ? new Date(e.end.dateTime).toISOString() : null,
            status: e.status === 'cancelled' ? 'cancelled' : 'confirmed',
            attendees: (e.attendees || []).filter((a) => !a.resource).map((a) => addrOf(a.email)).filter(Boolean),
            organizerEmail: addrOf(e.organizer?.email),
            updatedAt: e.updated || null,
            joinUrl: e.hangoutLink || null,
          });
        }
        pageToken = r?.nextPageToken || null;
        if (!pageToken) break;
      }
      return { events, cursor: startedAt, fullWindow: false };
    },
    async createEvent({ accessToken, event }) {
      const r = await call(fetchImpl, `${GOOGLE_EVENTS}${qs(event)}`, { method: 'POST', headers: { ...bearer(accessToken), 'Content-Type': 'application/json' }, body: JSON.stringify(toBody(event)) });
      return out(r);
    },
    async updateEvent({ accessToken, externalId, event }) {
      const r = await call(fetchImpl, `${GOOGLE_EVENTS}/${encodeURIComponent(externalId)}${qs(event)}`, { method: 'PATCH', headers: { ...bearer(accessToken), 'Content-Type': 'application/json' }, body: JSON.stringify(toBody({ ...event, addVideoLink: false })) });
      return out(r);
    },
    async deleteEvent({ accessToken, externalId }) {
      try {
        await call(fetchImpl, `${GOOGLE_EVENTS}/${encodeURIComponent(externalId)}?sendUpdates=none`, { method: 'DELETE', headers: bearer(accessToken) });
      } catch (err) {
        if (!(err instanceof ProviderError) || ![404, 410].includes(err.status)) throw err;
      }
    },
  };
}

// ─── Outlook calendar (Microsoft Graph) ──────────────────────────────────────

function outlookCalendarAdapter({ fetchImpl = globalThis.fetch, cfg = emailConfig(), now = Date.now } = {}) {
  const ms = cfg.microsoft;
  const base = `https://login.microsoftonline.com/${encodeURIComponent(ms.tenant)}/oauth2/v2.0`;
  const GRAPH = 'https://graph.microsoft.com/v1.0';
  const UTC = { Prefer: 'outlook.timezone="UTC"' };
  const token = (extra) =>
    call(fetchImpl, `${base}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ client_id: ms.clientId, client_secret: ms.clientSecret, scope: MS_SCOPES.join(' '), ...extra }),
    });
  const utcIso = (v) => (v ? new Date(`${String(v).replace(/(\.\d+)?Z?$/, '')}Z`).toISOString() : null);
  const toBody = (e) => ({
    subject: e.title,
    body: { contentType: 'text', content: e.description || '' },
    start: { dateTime: new Date(e.start).toISOString().replace('Z', ''), timeZone: 'UTC' },
    end: { dateTime: new Date(e.end).toISOString().replace('Z', ''), timeZone: 'UTC' },
    location: { displayName: e.location || '' },
    attendees: (e.attendees || []).map((address) => ({ emailAddress: { address }, type: 'required' })),
    ...(e.addVideoLink ? { isOnlineMeeting: true, onlineMeetingProvider: 'teamsForBusiness' } : {}),
  });
  const out = (r) => ({ externalId: r.id, joinUrl: r.onlineMeeting?.joinUrl || r.onlineMeetingUrl || null });
  return {
    provider: 'microsoft',
    authUrl({ state }) {
      return `${base}/authorize?${form({ client_id: ms.clientId, response_type: 'code', redirect_uri: redirectUri(cfg, 'microsoft'), response_mode: 'query', scope: MS_SCOPES.join(' '), prompt: 'select_account', state })}`;
    },
    async exchangeCode({ code }) {
      const t = await token({ code, grant_type: 'authorization_code', redirect_uri: redirectUri(cfg, 'microsoft') });
      const me = await call(fetchImpl, `${GRAPH}/me?$select=mail,userPrincipalName`, { headers: bearer(t.access_token) });
      return { accessToken: t.access_token, refreshToken: t.refresh_token || null, expiresAt: expiresAtFrom(t.expires_in, now), email: addrOf(me.mail || me.userPrincipalName) };
    },
    async refresh({ refreshToken }) {
      const t = await token({ refresh_token: refreshToken, grant_type: 'refresh_token' });
      return { accessToken: t.access_token, refreshToken: t.refresh_token || refreshToken, expiresAt: expiresAtFrom(t.expires_in, now) };
    },
    async freeBusy({ accessToken, from, to }) {
      const url = `${GRAPH}/me/calendarView?${form({ startDateTime: new Date(from).toISOString(), endDateTime: new Date(to).toISOString(), $select: 'start,end,showAs,isCancelled', $top: 250 })}`;
      const r = await call(fetchImpl, url, { headers: { ...bearer(accessToken), ...UTC } });
      return (r?.value || [])
        .filter((e) => !e.isCancelled && !['free', 'workingElsewhere'].includes(String(e.showAs || '').toLowerCase()))
        .map((e) => ({ start: utcIso(e.start?.dateTime), end: utcIso(e.end?.dateTime) }));
    },
    async listEvents({ accessToken, from, to }) {
      const startedAt = new Date(now()).toISOString();
      const url = `${GRAPH}/me/calendarView?${form({
        startDateTime: new Date(from).toISOString(), endDateTime: new Date(to).toISOString(), $top: 250,
        $select: 'id,subject,bodyPreview,location,start,end,isCancelled,isAllDay,attendees,organizer,lastModifiedDateTime,onlineMeeting',
      })}`;
      const r = await call(fetchImpl, url, { headers: { ...bearer(accessToken), ...UTC } });
      const events = (r?.value || [])
        .filter((e) => !e.isAllDay)
        .map((e) => ({
          id: e.id,
          title: e.subject || '(no title)',
          description: e.bodyPreview || '',
          location: e.location?.displayName || '',
          start: utcIso(e.start?.dateTime),
          end: utcIso(e.end?.dateTime),
          status: e.isCancelled ? 'cancelled' : 'confirmed',
          attendees: (e.attendees || []).map((a) => addrOf(a.emailAddress?.address)).filter(Boolean),
          organizerEmail: addrOf(e.organizer?.emailAddress?.address),
          updatedAt: e.lastModifiedDateTime || null,
          joinUrl: e.onlineMeeting?.joinUrl || null,
        }));
      return { events, cursor: startedAt, fullWindow: true };
    },
    async createEvent({ accessToken, event }) {
      const r = await call(fetchImpl, `${GRAPH}/me/events`, { method: 'POST', headers: { ...bearer(accessToken), 'Content-Type': 'application/json' }, body: JSON.stringify(toBody(event)) });
      return out(r);
    },
    async updateEvent({ accessToken, externalId, event }) {
      const r = await call(fetchImpl, `${GRAPH}/me/events/${encodeURIComponent(externalId)}`, { method: 'PATCH', headers: { ...bearer(accessToken), 'Content-Type': 'application/json' }, body: JSON.stringify(toBody({ ...event, addVideoLink: false })) });
      return out(r);
    },
    async deleteEvent({ accessToken, externalId }) {
      try {
        await call(fetchImpl, `${GRAPH}/me/events/${encodeURIComponent(externalId)}`, { method: 'DELETE', headers: bearer(accessToken) });
      } catch (err) {
        if (!(err instanceof ProviderError) || ![404, 410].includes(err.status)) throw err;
      }
    },
  };
}

// ─── Registry ────────────────────────────────────────────────────────────────

const overrides = new Map();
/** Test hook: setAdapter('google', mock) / setAdapter('google', null) to clear. */
function setAdapter(provider, adapter) {
  if (adapter) overrides.set(provider, adapter);
  else overrides.delete(provider);
}

function getAdapter(provider) {
  if (overrides.has(provider)) return overrides.get(provider);
  if (provider === 'google') return googleCalendarAdapter();
  if (provider === 'microsoft') return outlookCalendarAdapter();
  throw new Error(`Unknown calendar provider: ${provider}`);
}

module.exports = { GOOGLE_SCOPES, MS_SCOPES, redirectUri, googleCalendarAdapter, outlookCalendarAdapter, getAdapter, setAdapter };
