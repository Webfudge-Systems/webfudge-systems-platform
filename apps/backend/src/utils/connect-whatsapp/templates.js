'use strict';

/**
 * Connect C7: WhatsApp message templates. Create / edit / submit / sync status / render / send.
 * Provider calls go through the Gupshup adapter transport (mock in tests, never the network). Every query carries the org id.
 * A template belongs to one channel; `provider` is stored so direct Meta Cloud can be added later.
 */
const gupshup = require('./gupshup');
const { decryptCredentials } = require('../connect-crypto');

const UID = { tpl: 'api::connect.wa-template', channel: 'api::connect.channel', contact: 'api::contact.contact', deal: 'api::deal.deal', org: 'api::organization.organization' };
const q = (uid) => strapi.db.query(uid);
const fail = (status, message, code, extra = {}) => Object.assign(new Error(message), { status, code, ...extra });

const CATEGORIES = ['marketing', 'utility', 'authentication'];
const HEADER_TYPES = ['none', 'text', 'image', 'video', 'document'];
const NAME_RE = /^[a-z][a-z0-9_]{0,511}$/;
const LANG_RE = /^[a-z]{2,3}(_[A-Z]{2})?$/;
const VAR_RE = /\{\{\s*(\d+)\s*\}\}/g;
const EDITABLE = ['draft', 'rejected'];

/** Mapping sources a template variable can pull from at send time. */
const SOURCES = {
  'contact.name': (c) => [c.firstName, c.lastName].filter(Boolean).join(' '),
  'contact.firstName': (c) => c.firstName,
  'contact.lastName': (c) => c.lastName,
  'contact.phone': (c) => c.phone,
  'contact.email': (c) => c.email,
  'contact.company': (c) => c.companyName,
  'deal.name': (_c, d) => d?.name,
  'deal.value': (_c, d) => (d?.value == null ? '' : String(d.value)),
  'org.name': (_c, _d, o) => o?.name,
};

// ---- pure helpers --------------------------------------------------------------------------------
/** Sorted unique variable positions used in a text: "Hi {{1}}, {{2}}" -> [1, 2] */
function extractVars(text) {
  const out = new Set();
  for (const m of String(text || '').matchAll(VAR_RE)) out.add(Number(m[1]));
  return [...out].sort((a, b) => a - b);
}
const renderText = (text, values = []) => String(text || '').replace(VAR_RE, (_, n) => String(values[Number(n) - 1] ?? ''));

/**
 * Validates + normalises template input (WhatsApp rules). Collects every problem so the UI can show them together.
 * @param {{strict?: boolean}} opts strict (submit) additionally requires a sample value for every variable
 */
function validate(input = {}, { strict = false } = {}) {
  const errors = [];
  const name = String(input.name || '').trim();
  if (!NAME_RE.test(name)) errors.push('name must be lowercase letters, digits and underscores, starting with a letter');
  const category = String(input.category || '').toLowerCase();
  if (!CATEGORIES.includes(category)) errors.push(`category must be one of ${CATEGORIES.join(', ')}`);
  const language = String(input.language || 'en');
  if (!LANG_RE.test(language)) errors.push('language must look like "en" or "en_US"');

  const body = String(input.body || '').trim();
  if (!body) errors.push('body is required');
  if (body.length > 1024) errors.push('body is at most 1024 characters');
  const bodyVars = extractVars(body);
  bodyVars.forEach((n, i) => { if (n !== i + 1) errors.push('body variables must be numbered {{1}}, {{2}}, ... without gaps'); });
  if (bodyVars.length && (/^\s*\{\{/.test(body) || /\}\}\s*$/.test(body))) errors.push('body cannot start or end with a variable');
  if (/\n{3,}|[\t]|\s{5,}/.test(body)) errors.push('body cannot contain tabs, 3+ line breaks or 5+ spaces in a row');

  let header = { type: 'none' };
  if (input.header && input.header.type && input.header.type !== 'none') {
    const type = String(input.header.type);
    if (!HEADER_TYPES.includes(type)) errors.push('header.type must be text, image, video or document');
    else if (type === 'text') {
      const text = String(input.header.text || '').trim();
      if (!text) errors.push('header.text is required');
      if (text.length > 60) errors.push('header text is at most 60 characters');
      if (extractVars(text).length) errors.push('header text variables are not supported yet; put variables in the body');
      header = { type, text };
    } else {
      const mediaUrl = String(input.header.mediaUrl || '').trim();
      if (mediaUrl && !/^https:\/\//i.test(mediaUrl)) errors.push('header.mediaUrl must be an https URL');
      if (strict && !mediaUrl) errors.push('a sample header.mediaUrl is required to submit a media header');
      header = { type, mediaUrl };
    }
  }

  const footer = String(input.footer || '').trim();
  if (footer.length > 60) errors.push('footer is at most 60 characters');
  if (extractVars(footer).length) errors.push('footer cannot contain variables');

  const buttons = [];
  const raw = Array.isArray(input.buttons) ? input.buttons : [];
  if (raw.length > 10) errors.push('at most 10 buttons');
  for (const b of raw) {
    const type = String(b?.type || '');
    const text = String(b?.text || '').trim();
    if (!['quick_reply', 'url', 'call'].includes(type)) { errors.push('button type must be quick_reply, url or call'); continue; }
    if (!text || text.length > 25) errors.push('button text is required, at most 25 characters');
    if (type === 'url') {
      const url = String(b.url || '').trim();
      if (!/^https:\/\//i.test(url)) errors.push('URL button needs an https URL');
      buttons.push({ type, text, url });
    } else if (type === 'call') {
      const phone = String(b.phone || '').replace(/[^\d+]/g, '');
      if (phone.replace(/\D/g, '').length < 8) errors.push('call button needs a phone number');
      buttons.push({ type, text, phone });
    } else buttons.push({ type, text });
  }
  if (buttons.filter((b) => b.type === 'url').length > 2) errors.push('at most 2 URL buttons');
  if (buttons.filter((b) => b.type === 'call').length > 1) errors.push('at most 1 call button');

  const total = bodyVars.length;
  const bodyEx = Array.isArray(input.examples?.body) ? input.examples.body.map((v) => String(v ?? '')) : [];
  const headerEx = Array.isArray(input.examples?.header) ? input.examples.header.map((v) => String(v ?? '')) : [];
  if (strict) {
    for (let i = 0; i < total; i++) if (!bodyEx[i]) errors.push(`a sample value for {{${i + 1}}} is required to submit`);
  }

  const mappingIn = input.variableMapping && typeof input.variableMapping === 'object' ? input.variableMapping : {};
  const variableMapping = {};
  for (const [k, v] of Object.entries(mappingIn)) {
    const pos = Number(k);
    if (!Number.isInteger(pos) || pos < 1 || pos > total) { errors.push(`variableMapping key "${k}" does not match a body variable`); continue; }
    const s = String(v ?? '');
    if (!SOURCES[s] && !s.startsWith('fixed:')) { errors.push(`variableMapping {{${k}}}: unknown source "${s}"`); continue; }
    variableMapping[String(pos)] = s;
  }

  if (errors.length) throw fail(400, errors[0], 'INVALID_TEMPLATE', { errors });
  return { name, category, language, header, body, footer: footer || null, buttons, examples: { body: bodyEx, header: headerEx }, variableMapping };
}

const serialize = (t) => ({
  id: t.id, name: t.name, category: t.category, language: t.language, header: t.header || { type: 'none' }, body: t.body, footer: t.footer || null,
  buttons: t.buttons || [], variableMapping: t.variableMapping || {}, examples: t.examples || { body: [], header: [] }, variables: extractVars(t.body),
  provider: t.provider, providerTemplateId: t.providerTemplateId || null, status: t.status, rejectionReason: t.rejectionReason || null,
  submittedAt: t.submittedAt || null, lastSyncedAt: t.lastSyncedAt || null, channelId: t.channel?.id ?? t.channel ?? null, createdAt: t.createdAt, updatedAt: t.updatedAt,
});

/** Preview data for the UI bubble: header/body/footer/buttons with variables replaced by the given (or sample) values. */
function preview(t, values) {
  const body = values || t.examples?.body || [];
  const h = t.header || { type: 'none' };
  return {
    header: h.type === 'text' ? { type: 'text', text: renderText(h.text, values ? [values[0]] : t.examples?.header || []) } : h.type === 'none' ? null : h,
    body: renderText(t.body, body), footer: t.footer || null, buttons: t.buttons || [],
  };
}

// ---- persistence ---------------------------------------------------------------------------------
async function loadChannel(orgId, channelId) {
  const ch = Number.isInteger(Number(channelId)) ? await q(UID.channel).findOne({ where: { id: Number(channelId), organization: orgId } }) : null;
  if (!ch) throw fail(404, 'Channel not found', 'NOT_FOUND');
  if (ch.type !== 'whatsapp' || ch.provider !== 'gupshup') throw fail(400, 'Templates are managed on a WhatsApp (Gupshup) channel', 'BAD_CHANNEL');
  return ch;
}

async function get(orgId, id) {
  const n = Number(id);
  const t = Number.isInteger(n) ? await q(UID.tpl).findOne({ where: { id: n, organization: orgId }, populate: { channel: true } }) : null;
  if (!t) throw fail(404, 'Template not found', 'NOT_FOUND');
  return t;
}

async function assertUnique(orgId, channelId, name, language, exceptId) {
  const dup = await q(UID.tpl).findOne({ where: { organization: orgId, channel: channelId, name, language, ...(exceptId ? { id: { $ne: exceptId } } : {}) } });
  if (dup) throw fail(409, 'A template with this name and language already exists on this channel', 'DUPLICATE');
}

async function list(orgId, { channelId, status } = {}) {
  const where = { organization: orgId, ...(channelId ? { channel: Number(channelId) } : {}), ...(status ? { status } : {}) };
  const rows = await q(UID.tpl).findMany({ where, populate: { channel: true }, orderBy: { id: 'desc' }, limit: 500 });
  return rows.map(serialize);
}

async function create(orgId, userId, input) {
  const ch = await loadChannel(orgId, input.channelId);
  const v = validate(input);
  await assertUnique(orgId, ch.id, v.name, v.language);
  const t = await q(UID.tpl).create({ data: { ...v, provider: ch.provider, status: 'draft', channel: ch.id, organization: orgId, createdByUser: userId }, populate: { channel: true } });
  return serialize(t);
}

async function update(orgId, id, input) {
  const t = await get(orgId, id);
  if (!EDITABLE.includes(t.status)) throw fail(409, 'Only draft or rejected templates can be edited. Approved templates are immutable at the provider; create a new one.', 'NOT_EDITABLE');
  const v = validate({ ...serialize(t), ...input });
  await assertUnique(orgId, t.channel.id, v.name, v.language, t.id);
  const next = await q(UID.tpl).update({ where: { id: t.id }, data: { ...v, ...(t.status === 'rejected' ? { status: 'draft', rejectionReason: null, providerTemplateId: null } : {}) }, populate: { channel: true } });
  return serialize(next);
}

async function remove(orgId, id) {
  const t = await get(orgId, id);
  // Provider-side deletion is not implemented: a submitted template stays in the Gupshup account.
  await q(UID.tpl).delete({ where: { id: t.id } });
  return { id: t.id, providerCopyRemains: Boolean(t.providerTemplateId) };
}

// ---- provider: submit + sync ----------------------------------------------------------------------
function credsOf(ch) {
  try {
    return ch.credentialsEncrypted ? decryptCredentials(ch.credentialsEncrypted) : {};
  } catch {
    throw fail(400, 'Channel credentials cannot be read', 'BAD_CREDENTIALS');
  }
}

async function submit(orgId, id) {
  const t = await get(orgId, id);
  if (!EDITABLE.includes(t.status)) throw fail(409, `A ${t.status} template cannot be submitted`, 'NOT_SUBMITTABLE');
  const ch = await loadChannel(orgId, t.channel.id);
  const v = validate(serialize(t), { strict: true });
  const req = gupshup.buildTemplateCreateRequest({ creds: credsOf(ch), template: v });
  let r;
  try {
    r = gupshup.parseTemplateCreate(await gupshup.getTransport()(req));
  } catch (e) {
    throw e.status ? e : fail(502, 'Provider unreachable', 'PROVIDER_ERROR');
  }
  const next = await q(UID.tpl).update({ where: { id: t.id }, data: { status: r.status, providerTemplateId: r.providerTemplateId, submittedAt: new Date(), rejectionReason: null, lastSyncedAt: new Date() }, populate: { channel: true } });
  return serialize(next);
}

/** Applies a provider status (sync or callback) to the matching template. Returns null when none matches. */
async function applyProviderStatus(orgId, channelId, ev) {
  const t = await q(UID.tpl).findOne({ where: { organization: orgId, channel: channelId, providerTemplateId: ev.providerTemplateId } });
  if (!t) return null;
  const data = { status: ev.status, rejectionReason: ev.status === 'rejected' ? String(ev.reason || 'Rejected by WhatsApp').slice(0, 500) : null, lastSyncedAt: new Date() };
  await q(UID.tpl).update({ where: { id: t.id }, data });
  return { id: t.id, status: ev.status };
}

/** Pulls every template of the channel's provider account; updates known ones and imports unknown ones (as read-only approved/pending copies). */
async function sync(orgId, channelId) {
  const ch = await loadChannel(orgId, channelId);
  const res = await gupshup.getTransport()(gupshup.buildTemplateListRequest({ creds: credsOf(ch) }));
  const remote = gupshup.parseTemplateList(res);
  let updated = 0;
  let imported = 0;
  for (const r of remote) {
    if (await applyProviderStatus(orgId, ch.id, { providerTemplateId: r.providerTemplateId, status: r.status, reason: r.reason })) { updated += 1; continue; }
    const byName = await q(UID.tpl).findOne({ where: { organization: orgId, channel: ch.id, name: r.name, language: r.language } });
    if (byName) {
      await q(UID.tpl).update({ where: { id: byName.id }, data: { providerTemplateId: r.providerTemplateId, status: r.status, rejectionReason: r.status === 'rejected' ? r.reason : null, lastSyncedAt: new Date() } });
      updated += 1;
      continue;
    }
    if (!NAME_RE.test(String(r.name || '')) || !CATEGORIES.includes(r.category) || !r.body) continue;
    await q(UID.tpl).create({ data: { name: r.name, category: r.category, language: r.language, body: r.body, header: { type: 'none' }, buttons: [], variableMapping: {}, examples: { body: [], header: [] }, provider: ch.provider, providerTemplateId: r.providerTemplateId, status: r.status, rejectionReason: r.status === 'rejected' ? r.reason : null, lastSyncedAt: new Date(), channel: ch.id, organization: orgId } });
    imported += 1;
  }
  return { remote: remote.length, updated, imported };
}

// ---- send ----------------------------------------------------------------------------------------
/** Positional parameter values: explicit overrides win, then the saved mapping (contact / latest deal / org / fixed text). */
async function resolveParams(orgId, t, conversation, overrides = {}) {
  const vars = extractVars(t.body);
  if (!vars.length) return [];
  const contactId = conversation.contact?.id ?? conversation.contact;
  const contact = contactId ? (await q(UID.contact).findOne({ where: { id: contactId, organization: orgId } })) || conversation.contact || {} : {};
  const deal = contactId ? await q(UID.deal).findOne({ where: { organization: orgId, contact: contactId }, orderBy: { id: 'desc' } }) : null;
  const org = await q(UID.org).findOne({ where: { id: orgId } });
  const out = [];
  for (const n of vars) {
    const mapped = (t.variableMapping || {})[String(n)];
    let val = overrides[String(n)] ?? (Array.isArray(overrides) ? overrides[n - 1] : undefined);
    if (val === undefined || val === null || val === '') {
      if (mapped?.startsWith('fixed:')) val = mapped.slice(6);
      else if (SOURCES[mapped]) val = SOURCES[mapped](contact, deal, org);
    }
    val = String(val ?? '').replace(/[\r\n\t]+/g, ' ').trim();
    if (!val) throw fail(422, `No value for {{${n}}}. Fill it in or map it to a field that has data.`, 'MISSING_VARIABLE', { variable: n });
    out.push(val);
  }
  return out;
}

/** Builds the outbound template message for a conversation (does not queue it). Only approved templates on the conversation's own channel. */
async function buildMessage(orgId, id, conversation, overrides) {
  const t = await get(orgId, id);
  if (t.status !== 'approved') throw fail(422, `Template is ${t.status}; only approved templates can be sent`, 'TEMPLATE_NOT_APPROVED');
  const convChannel = conversation.channel?.id ?? conversation.channel;
  if (Number(convChannel) !== Number(t.channel.id)) throw fail(422, 'This template belongs to a different channel', 'WRONG_CHANNEL');
  if (!t.providerTemplateId) throw fail(422, 'Template has no provider id; sync it first', 'TEMPLATE_NOT_SYNCED');
  const params = await resolveParams(orgId, t, conversation, overrides);
  const h = t.header || { type: 'none' };
  const media = h.type !== 'none' && h.type !== 'text' && h.mediaUrl ? { kind: h.type, url: h.mediaUrl } : undefined;
  return {
    type: 'template',
    body: renderText(t.body, params),
    template: { id: t.providerTemplateId, name: t.name, language: t.language, category: t.category, params, localId: t.id }, // category is server-set: consent rules read it
    ...(media ? { media } : {}),
  };
}

module.exports = { UID, CATEGORIES, SOURCES, extractVars, renderText, validate, serialize, preview, list, get, create, update, remove, submit, sync, applyProviderStatus, resolveParams, buildMessage };
