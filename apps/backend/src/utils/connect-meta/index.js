'use strict';

/**
 * Connect (C10): Instagram DM + Facebook Messenger via the Meta Graph API.
 *  - connect: signed-state OAuth start/complete + page selection (stateless: an encrypted `selection` blob
 *    carries the page tokens between the two calls, nothing is stored until a page is chosen)
 *  - inbound: webhook verification, parsing, mapping into connect-inbox ingestInboundMessage (all hooks keep firing)
 *  - outbound: window guard before queueing, Graph send after queueing (hooked from queueOutboundMessage)
 * Page tokens live only in channel.credentialsEncrypted (AES-256-GCM, CONNECT_CREDENTIALS_KEY).
 */
const crypto = require('node:crypto');
const I = require('../connect-inbox');
const realtime = require('../connect-realtime');
const { encryptCredentials, decryptCredentials } = require('../connect-crypto');
const { getTransport, GraphError } = require('./graph');
const { evaluateWindow, WINDOW_TEXT } = require('./window');

const PROVIDER = 'meta_graph';
const TYPES = ['instagram', 'messenger'];
const SUBSCRIBED_FIELDS = ['messages', 'messaging_postbacks', 'message_reads', 'message_deliveries', 'message_echoes'];
const STATE_TTL_MS = 10 * 60000;
const SELECTION_TTL_MS = 15 * 60000;
const q = (uid) => strapi.db.query(uid);
const fail = (status, message, code) => Object.assign(new Error(message), { status, code });

const handles = (channel) => TYPES.includes(channel?.type) && channel?.provider === PROVIDER;

// ---- config ---------------------------------------------------------------------------------------
const cfg = () => ({
  appSecret: process.env.META_APP_SECRET || '',
  verifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN || '',
  redirectUri: process.env.META_OAUTH_REDIRECT_URI || '',
});
function status() {
  const c = cfg();
  const t = getTransport();
  return { mode: t.mode, appConfigured: !!(process.env.META_APP_ID && c.appSecret), webhookConfigured: !!(c.appSecret && c.verifyToken) };
}

// ---- signed OAuth state ---------------------------------------------------------------------------
const stateKey = () => crypto.createHash('sha256').update(`connect-meta-state:${process.env.CONNECT_CREDENTIALS_KEY || ''}`).digest();
const sign = (s) => crypto.createHmac('sha256', stateKey()).update(s).digest('base64url');
function makeState(orgId, userId) {
  const body = Buffer.from(JSON.stringify({ o: orgId, u: userId, exp: Date.now() + STATE_TTL_MS, n: crypto.randomBytes(6).toString('hex') })).toString('base64url');
  return `${body}.${sign(body)}`;
}
function readState(state, orgId, userId) {
  const [body, sig] = String(state || '').split('.');
  const ok = body && sig && sig.length === sign(body).length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(sign(body)));
  if (!ok) throw fail(400, 'Invalid connect state. Start the connection again.');
  const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (p.o !== orgId || p.u !== userId) throw fail(400, 'This connect link belongs to a different user or organization.');
  if (p.exp < Date.now()) throw fail(400, 'The connect link expired. Start the connection again.');
  return p;
}

async function oauthStart({ orgId, userId, redirectUri }) {
  const state = makeState(orgId, userId);
  const uri = String(redirectUri || cfg().redirectUri || '').slice(0, 500);
  return { url: getTransport().authUrl({ state, redirectUri: uri }), state, mode: getTransport().mode };
}

async function oauthComplete({ orgId, userId, code, state, redirectUri }) {
  readState(state, orgId, userId);
  if (!code) throw fail(400, 'code is required');
  const t = getTransport();
  let pages;
  try {
    const { accessToken } = await t.exchangeCode({ code: String(code), redirectUri: String(redirectUri || cfg().redirectUri || '') });
    pages = await t.listPages({ token: accessToken });
  } catch (e) {
    if (e instanceof GraphError) throw fail(400, `Meta rejected the connection: ${e.message}`);
    throw e;
  }
  const selection = encryptCredentials({ orgId, userId, exp: Date.now() + SELECTION_TTL_MS, pages });
  return { selection, pages: pages.map((p) => ({ id: p.id, name: p.name, instagram: p.instagram ? { id: p.instagram.id, username: p.instagram.username || null } : null })) };
}

async function connectPage({ orgId, userId, selection, pageId, platforms }) {
  let sel;
  try {
    sel = decryptCredentials(selection);
  } catch {
    throw fail(400, 'Invalid selection. Start the connection again.');
  }
  if (sel.orgId !== orgId || sel.userId !== userId) throw fail(400, 'This selection belongs to a different user or organization.');
  if (sel.exp < Date.now()) throw fail(400, 'The selection expired. Start the connection again.');
  const page = (sel.pages || []).find((p) => String(p.id) === String(pageId));
  if (!page) throw fail(400, 'Page not found in this selection');
  const want = [...new Set((Array.isArray(platforms) && platforms.length ? platforms : ['messenger', 'instagram']).map(String))];
  if (want.some((p) => !TYPES.includes(p))) throw fail(400, `platforms must be among ${TYPES.join(', ')}`);
  if (want.includes('instagram') && !page.instagram) throw fail(400, 'This Page has no linked Instagram professional account');
  await getTransport().subscribePage({ pageId: page.id, token: page.accessToken, fields: SUBSCRIBED_FIELDS }).catch((e) => {
    throw fail(502, `Could not subscribe the Page to webhooks: ${e.message}`);
  });
  const out = [];
  for (const type of want) {
    const externalId = type === 'instagram' ? String(page.instagram.id) : String(page.id);
    const name = type === 'instagram' ? `Instagram @${page.instagram.username || page.instagram.id}` : `Messenger · ${page.name}`;
    const credentials = { accessToken: page.accessToken, pageId: String(page.id), pageName: page.name, ...(type === 'instagram' ? { igUserId: externalId } : {}) };
    const cols = I.credentialColumns(credentials, encryptCredentials);
    const existing = await q(I.UID.channel).findOne({ where: { organization: orgId, type, externalId } });
    // a Meta account can belong to one organization only: inbound routing is by externalId
    const taken = await q(I.UID.channel).findOne({ where: { type, externalId, provider: PROVIDER, organization: { $ne: orgId } } });
    if (taken) throw fail(400, `This ${type === 'instagram' ? 'Instagram account' : 'Page'} is already connected to another organization`);
    const row = existing
      ? await q(I.UID.channel).update({ where: { id: existing.id }, data: { ...cols, name, provider: PROVIDER, status: 'active' } })
      : await q(I.UID.channel).create({ data: { name, type, provider: PROVIDER, externalId, status: 'active', organization: orgId, ...cols } });
    out.push(I.serializeChannel(row));
  }
  return out;
}

// ---- webhook --------------------------------------------------------------------------------------
function verifySignature(raw, header, appSecret) {
  if (!appSecret || !raw || typeof header !== 'string' || !header.startsWith('sha256=')) return false;
  const want = crypto.createHmac('sha256', appSecret).update(raw).digest('hex');
  const got = header.slice(7);
  return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

function verifyHandshake(query) {
  const { verifyToken } = cfg();
  const given = String(query['hub.verify_token'] || '');
  const ok = !!verifyToken && query['hub.mode'] === 'subscribe' && given.length === verifyToken.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(verifyToken));
  return ok ? String(query['hub.challenge'] || '') : null;
}

function mapAttachments(atts = []) {
  const items = atts.filter((a) => a && a.type).map((a) => ({ kind: a.type, url: a.payload?.url || null, title: a.title || null }));
  return items.length ? { kind: items[0].kind, url: items[0].url, items } : null;
}

/** One messaging event -> inbound message input, or null when it should be ignored. */
function mapMessage(ev) {
  const m = ev.message;
  if (!m || m.is_echo || !m.mid) return null;
  const media = mapAttachments(m.attachments);
  const mention = (m.attachments || []).some((a) => a.type === 'story_mention');
  const story = m.reply_to?.story ? { kind: 'story_reply', url: m.reply_to.story.url || null, id: m.reply_to.story.id || null } : mention ? { kind: 'story_mention', url: media?.url || null } : null;
  let body = m.text ?? null;
  if (!body && mention) body = '[Story mention]';
  else if (!body && story) body = '[Story reply]';
  const interactive = story || (m.quick_reply?.payload ? { kind: 'quick_reply', payload: String(m.quick_reply.payload).slice(0, 200) } : null);
  return { type: media && !m.text ? 'media' : 'text', body, media, interactive, providerMessageId: m.mid, sentAt: ev.timestamp ? new Date(Number(ev.timestamp)) : new Date(), referral: require('../connect-ctwa').fromMeta(ev) }; // C17: ad referral
}

async function findChannel(type, externalId) {
  return q(I.UID.channel).findOne({ where: { type, externalId: String(externalId), provider: PROVIDER, status: 'active' }, populate: { organization: true } });
}

async function updateStatuses({ org, channel, contactId, mids, watermark, to }) {
  const rank = { sent: 1, delivered: 2, read: 3 };
  const where = { organization: org.id, channel: channel.id, direction: 'outbound' };
  const rows = await q(I.UID.message).findMany({ where, populate: { conversation: true }, orderBy: { id: 'desc' }, limit: 300 });
  const hit = rows.filter((m) => {
    if (rank[m.status] === undefined || rank[m.status] >= rank[to]) return false;
    if (m.conversation?.externalContactId !== String(contactId)) return false;
    if (mids?.length) return mids.includes(m.providerMessageId);
    return watermark && m.sentAt && new Date(m.sentAt).getTime() <= Number(watermark);
  });
  for (const m of hit) {
    const u = await q(I.UID.message).update({ where: { id: m.id }, data: { status: to } });
    realtime.publish(org.id, { type: 'message.updated', conversationId: m.conversation.id, message: I.serializeMessage({ ...u, conversation: { id: m.conversation.id } }) });
  }
  return hit.length;
}

async function profileName(channel, creds, org, userId, platform) {
  const exists = await q(I.UID.conversation).findOne({ where: { organization: org.id, channel: channel.id, externalContactId: String(userId) } });
  if (exists) return null;
  try {
    return (await getTransport().getProfile({ userId, platform, token: creds.accessToken })).name || null;
  } catch {
    return null; // a profile failure must never drop the message
  }
}

/** Process an already signature-verified webhook body. Never throws per event. */
async function handleWebhook(payload) {
  const out = { messages: 0, duplicates: 0, statuses: 0, ignored: 0, errors: 0 };
  const type = payload?.object === 'instagram' ? 'instagram' : payload?.object === 'page' ? 'messenger' : null;
  if (!type) return out;
  for (const entry of payload.entry || []) {
    const channel = await findChannel(type, entry.id);
    if (!channel) {
      out.ignored += (entry.messaging || []).length;
      continue;
    }
    const org = channel.organization;
    let creds = {};
    try {
      creds = I.readChannelCredentials(channel);
    } catch {
      /* unreadable credentials: ingest still works, profile lookup is skipped */
    }
    for (const ev of entry.messaging || []) {
      try {
        const userId = ev.sender?.id;
        if (ev.message) {
          const msg = mapMessage(ev);
          if (!msg || !userId || String(userId) === String(entry.id)) {
            out.ignored += 1;
            continue;
          }
          const profile = await profileName(channel, creds, org, userId, type);
          const r = await I.ingestInboundMessage({ org, channel, externalContactId: String(userId), message: { ...msg, profileName: profile } });
          r.duplicate ? (out.duplicates += 1) : (out.messages += 1);
        } else if (ev.read && userId) {
          out.statuses += await updateStatuses({ org, channel, contactId: userId, watermark: ev.read.watermark, to: 'read' });
        } else if (ev.delivery && userId) {
          out.statuses += await updateStatuses({ org, channel, contactId: userId, mids: ev.delivery.mids, watermark: ev.delivery.watermark, to: 'delivered' });
        } else out.ignored += 1;
      } catch (e) {
        out.errors += 1;
        strapi.log.warn(`[connect-meta] webhook event failed: ${e?.message || e}`);
      }
    }
  }
  return out;
}

// ---- outbound -------------------------------------------------------------------------------------
async function lastInboundAt(orgId, conversationId) {
  const m = await q(I.UID.message).findOne({ where: { organization: orgId, conversation: conversationId, direction: 'inbound' }, orderBy: { sentAt: 'desc' } });
  return m?.sentAt || m?.createdAt || null;
}

async function windowFor({ orgId, conversationId, human = true, now }) {
  return evaluateWindow({ lastInboundAt: await lastInboundAt(orgId, conversationId), human, now });
}

async function resolveChannel(conversation) {
  const ch = conversation.channel;
  if (ch?.type) return ch;
  const id = Number(ch?.id ?? ch);
  return id ? q(I.UID.channel).findOne({ where: { id } }) : null;
}

/** Called by queueOutboundMessage BEFORE a message is created. Throws 400 (code) for unsupported content / closed window. */
async function beforeSend({ orgId, conversation, message = {} }) {
  const channel = await resolveChannel(conversation);
  if (!handles(channel)) return null;
  const type = message.type || 'text';
  if (type === 'template' || type === 'interactive') throw fail(400, `${channel.type === 'instagram' ? 'Instagram' : 'Messenger'} does not support ${type} messages here. Send text or an image.`, 'UNSUPPORTED_MESSAGE_TYPE');
  if (type === 'media' && !/^https:\/\//i.test(String(message.media?.url || ''))) throw fail(400, 'Media needs a public https URL', 'UNSUPPORTED_MESSAGE_TYPE');
  const human = message.sender !== 'ai' && message.sender !== 'system';
  const w = await windowFor({ orgId, conversationId: conversation.id, human });
  if (!w.open) throw fail(400, WINDOW_TEXT[w.reason] || WINDOW_TEXT.expired, 'MESSAGING_WINDOW_CLOSED');
  return w;
}

function payloadOf(msg) {
  if (msg.type === 'media') {
    const kind = ['image', 'video', 'audio'].includes(msg.media?.kind) ? msg.media.kind : 'file';
    return { attachment: { type: kind === 'file' ? 'file' : kind, payload: { url: msg.media.url, is_reusable: true } } };
  }
  return { text: String(msg.body || '').slice(0, 1000) };
}

/** Called by queueOutboundMessage AFTER the queued row exists. Sends via Graph and records the outcome. */
async function afterSend({ orgId, conversation, msg, window }) {
  const channel = await resolveChannel(conversation);
  if (!handles(channel)) return msg;
  const w = window || (await windowFor({ orgId, conversationId: conversation.id, human: msg.sender !== 'ai' }));
  let data;
  try {
    const creds = I.readChannelCredentials(channel);
    if (!creds.accessToken) throw new Error('Channel has no access token. Reconnect it.');
    const media = payloadOf(msg);
    const r = await getTransport().sendMessage({
      senderId: channel.type === 'instagram' ? creds.igUserId || channel.externalId : creds.pageId || channel.externalId,
      recipientId: conversation.externalContactId, payload: media, messagingType: w.messagingType || 'RESPONSE', tag: w.tag || undefined, token: creds.accessToken,
    });
    data = { status: 'sent', providerMessageId: r.messageId, errorMessage: null };
  } catch (e) {
    data = { status: 'failed', errorMessage: String(e?.message || 'Send failed').slice(0, 250) };
    strapi.log.warn(`[connect-meta] send failed for message ${msg.id}: ${data.errorMessage}`);
  }
  const updated = await q(I.UID.message).update({ where: { id: msg.id }, data });
  realtime.publish(orgId, { type: 'message.updated', conversationId: conversation.id, message: I.serializeMessage({ ...updated, conversation: { id: conversation.id } }) });
  return updated;
}

// ---- contact merge ----------------------------------------------------------------------------------
/** Re-point an IG / Messenger identity (and its conversations) to an existing Grow contact. */
async function mergeIdentity({ orgId, kind, value, contactId }) {
  if (!TYPES.includes(kind)) throw fail(400, 'kind must be instagram or messenger');
  const target = await q(I.UID.contact).findOne({ where: { id: contactId, organization: orgId } }).catch(() => null);
  if (!target) throw fail(404, 'Contact not found');
  const key = `${orgId}:${kind}:${String(value).trim()}`;
  const ident = await q(I.UID.identity).findOne({ where: { identityKey: key, organization: orgId }, populate: { contact: true } });
  if (!ident) throw fail(404, 'No such Instagram / Messenger identity');
  const from = ident.contact?.id;
  await q(I.UID.identity).update({ where: { id: ident.id }, data: { contact: target.id } });
  const convs = await q(I.UID.conversation).findMany({ where: { organization: orgId, externalContactId: String(value), channel: { type: kind } } });
  for (const c of convs) await q(I.UID.conversation).update({ where: { id: c.id }, data: { contact: target.id } });
  return { merged: true, fromContactId: from || null, contactId: target.id, conversations: convs.length };
}

module.exports = {
  PROVIDER, TYPES, handles, status, oauthStart, oauthComplete, connectPage,
  verifySignature, verifyHandshake, handleWebhook, mapMessage,
  windowFor, beforeSend, afterSend, mergeIdentity, cfg,
};
