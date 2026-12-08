'use strict';

/**
 * G17 telephony providers. One adapter per provider:
 *   fields                           credential fields the org must supply (name, label, secret?)
 *   connect({creds, agent, customer, callerId, record, callbackUrl})  bridge agent first, then customer → { providerCallId }
 *   verifyWebhook({creds, event})    provider-level check on top of the per-org secret in the webhook URL
 *   parseWebhook({query, body})      normalise to { providerCallId, direction, status, from, to, customerNumber,
 *                                    agentNumber, durationSec, recordingUrl, startedAt, endedAt }
 * Everything goes through ./transport so tests (and CALLING_TRANSPORT=mock) never reach the network.
 *
 * Exotel is written against its documented "connect two numbers" API and status callback.
 * Knowlarity is written against its click-to-call (makecall) API and CDR callback; field names for the
 * callback follow the public docs and are NOT yet verified against a live account.
 */
const { getTransport } = require('./transport');

class ProviderError extends Error {
  constructor(message, { status = 502, code = 'PROVIDER_ERROR' } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const PROVIDERS = ['exotel', 'knowlarity'];

const str = (v) => (v == null ? '' : String(v).trim());
const num = (v) => {
  const n = parseInt(String(v ?? '').replace(/[^\d-]/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const iso = (v) => {
  if (!v) return null;
  const d = new Date(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(String(v)) ? `${String(v).replace(' ', 'T')}+05:30` : v); // provider timestamps are IST
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const httpUrl = (v) => (/^https?:\/\//i.test(str(v)) ? str(v) : null);
const form = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)])).toString();

const exotel = {
  name: 'exotel',
  label: 'Exotel',
  fields: [
    { name: 'accountSid', label: 'Account SID' },
    { name: 'apiKey', label: 'API key', secret: true },
    { name: 'apiToken', label: 'API token', secret: true },
    { name: 'subdomain', label: 'API domain', optional: true, hint: 'api.exotel.com (default) or api.in.exotel.com' },
  ],
  async connect({ creds, agent, customer, callerId, record, callbackUrl }) {
    const host = str(creds.subdomain) || 'api.exotel.com';
    const res = await getTransport().request({
      method: 'POST',
      url: `https://${host}/v1/Accounts/${encodeURIComponent(creds.accountSid)}/Calls/connect.json`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      basicAuth: { user: creds.apiKey, pass: creds.apiToken },
      body: form({ From: agent, To: customer, CallerId: callerId, CallType: 'trans', Record: record ? 'true' : 'false', StatusCallback: callbackUrl }),
    });
    const sid = res.body?.Call?.Sid || res.body?.call?.sid;
    if (res.status >= 400 || !sid) {
      const msg = res.body?.RestException?.Message || (typeof res.body === 'string' ? res.body.slice(0, 200) : '') || `HTTP ${res.status}`;
      throw new ProviderError(`Exotel refused the call: ${msg}`, { code: res.status === 401 ? 'PROVIDER_AUTH' : 'PROVIDER_ERROR' });
    }
    return { providerCallId: String(sid) };
  },
  verifyWebhook({ creds, event }) {
    return !event.accountSid || !creds.accountSid || event.accountSid === creds.accountSid;
  },
  parseWebhook({ query = {}, body = {} }) {
    const p = { ...query, ...body };
    const dir = str(p.Direction).toLowerCase();
    const inbound = dir.startsWith('incoming') || dir === 'inbound';
    const status = ({ completed: 'completed', 'in-progress': 'in_progress', ringing: 'ringing', 'no-answer': 'no_answer', busy: 'busy', failed: 'failed', canceled: 'canceled', cancelled: 'canceled', queued: 'initiated' })[str(p.Status || p.CallStatus).toLowerCase()] || 'in_progress';
    const from = str(p.From || p.CallFrom);
    const to = str(p.To || p.CallTo);
    return {
      accountSid: str(p.AccountSid) || null,
      providerCallId: str(p.CallSid || p.Sid),
      direction: inbound ? 'inbound' : 'outbound',
      status,
      from,
      to,
      customerNumber: inbound ? from : to,
      agentNumber: inbound ? str(p.DialWhomNumber) : from,
      durationSec: num(p.ConversationDuration ?? p.Duration ?? p.DialCallDuration),
      recordingUrl: httpUrl(p.RecordingUrl),
      startedAt: iso(p.StartTime || p.DateCreated),
      endedAt: iso(p.EndTime),
    };
  },
};

const knowlarity = {
  name: 'knowlarity',
  label: 'Knowlarity',
  fields: [
    { name: 'srNumber', label: 'Super Receptionist (SR) number' },
    { name: 'apiKey', label: 'x-api-key', secret: true },
    { name: 'authKey', label: 'Authorization key', secret: true },
  ],
  async connect({ creds, agent, customer, callerId }) {
    const res = await getTransport().request({
      method: 'POST',
      url: 'https://kpi.knowlarity.com/Basic/v1/account/call/makecall',
      headers: { 'Content-Type': 'application/json', Authorization: creds.authKey, 'x-api-key': creds.apiKey },
      body: JSON.stringify({ k_number: creds.srNumber, agent_number: agent, customer_number: customer, caller_id: callerId || creds.srNumber }),
    });
    const id = res.body?.success?.call_id || res.body?.call_id;
    if (res.status >= 400 || !id) {
      const msg = res.body?.error?.message || res.body?.message || (typeof res.body === 'string' ? res.body.slice(0, 200) : '') || `HTTP ${res.status}`;
      throw new ProviderError(`Knowlarity refused the call: ${msg}`, { code: res.status === 401 || res.status === 403 ? 'PROVIDER_AUTH' : 'PROVIDER_ERROR' });
    }
    return { providerCallId: String(id) };
  },
  verifyWebhook({ creds, event }) {
    return !event.srNumber || !creds.srNumber || event.srNumber.replace(/\D/g, '').endsWith(creds.srNumber.replace(/\D/g, '').slice(-10));
  },
  parseWebhook({ query = {}, body = {} }) {
    const p = { ...query, ...body };
    const type = str(p.business_call_type || p.call_type).toLowerCase();
    const inbound = /in|missed/.test(type) && !/out/.test(type);
    const raw = str(p.call_status || p.Call_Status || p.status).toLowerCase();
    const duration = num(p.call_duration ?? p.duration);
    let status = 'completed';
    if (/missed|no.?answer|unanswered/.test(raw) || /missed/.test(type)) status = 'no_answer';
    else if (/busy/.test(raw)) status = 'busy';
    else if (/fail|error/.test(raw)) status = 'failed';
    else if (/cancel/.test(raw)) status = 'canceled';
    else if (!duration && !raw) status = 'no_answer';
    const customer = str(p.customer_number);
    const agent = str(p.agent_number);
    return {
      srNumber: str(p.knowlarity_number || p.k_number) || null,
      providerCallId: str(p.uuid || p.call_id),
      direction: inbound ? 'inbound' : 'outbound',
      status,
      from: inbound ? customer : agent,
      to: inbound ? agent || str(p.knowlarity_number) : customer,
      customerNumber: customer,
      agentNumber: agent,
      durationSec: duration,
      recordingUrl: httpUrl(p.resource_url || p.call_recording),
      startedAt: iso(p.start_time),
      endedAt: iso(p.end_time),
    };
  },
};

const REGISTRY = { exotel, knowlarity };
const overrides = {};

function getAdapter(name) {
  return overrides[name] || REGISTRY[name] || null;
}
/** Tests: replace an adapter (null restores the real one). */
function setAdapter(name, adapter) {
  if (adapter) overrides[name] = adapter;
  else delete overrides[name];
}

module.exports = { PROVIDERS, ProviderError, getAdapter, setAdapter };
