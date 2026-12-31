'use strict';

/**
 * How workflows talk to customers. Everything goes through Fudge Connect, so the 24h WhatsApp window (C5),
 * consent (C20) and delivery status are the same as a message typed in the inbox. Nothing is faked: when a
 * message cannot go out the step fails and the reason shows in the run history.
 */
const fail = (code, message, retryable = false) => Object.assign(new Error(message), { code, retryable });
const NOT_READY = ['NO_CONNECT', 'CONNECT_LOCKED', 'NO_CHANNEL'];

/** Connect errors carry an HTTP status; a run should only be retried when trying again could help. */
function wrap(e) {
  if (NOT_READY.includes(e.code)) return fail('CHANNEL_UNAVAILABLE', `WhatsApp is not available: ${e.message}`);
  if (e.code === 'WINDOW_CLOSED') return fail(e.code, 'The customer has not written in the last 24 hours, so WhatsApp only allows an approved template. Choose one in this step.');
  if (e.status && e.status < 500) return fail(e.code || 'SEND_REFUSED', e.message);
  return Object.assign(e, { retryable: true });
}

/** { available, reason } for this organization. */
async function whatsappStatus(orgId) {
  const { getOrgAccess } = require('../saas-access');
  const access = (await getOrgAccess(strapi, orgId).catch(() => null))?.connect?.access || 'none';
  if (access === 'none') return { available: false, reason: 'Add Fudge Connect to send WhatsApp messages.' };
  if (access !== 'full') return { available: false, reason: 'Fudge Connect is locked until you choose a plan.' };
  if (!(await require('../grow-whatsapp').whatsappChannels(orgId)).length) return { available: false, reason: 'Connect a WhatsApp number in Fudge Connect first.' };
  return { available: true };
}

/** Send to a record's chat ({ dealId | contactId | leadCompanyId }) or to a phone number. */
async function sendWhatsapp({ orgId, userId, target, body, templateId, meta }) {
  try {
    return await require('../grow-whatsapp').send({ orgId, userId, role: 'admin', target, body, templateId, automated: meta || {} });
  } catch (e) {
    throw wrap(e);
  }
}

/** Answer in the chat that started the run, on whatever channel it came from. */
async function reply({ orgId, conversationId, body, meta }) {
  const I = require('../connect-inbox');
  const conversation = conversationId ? await I.loadConversation(orgId, conversationId) : null;
  if (!conversation) throw fail('NOT_FOUND', 'This run has no chat to reply in. Use it with a chat trigger.');
  try {
    const msg = await I.queueOutboundMessage({ orgId, conversation, userId: null, message: { type: 'text', body, category: 'service', sender: 'system', aiMeta: meta } });
    return { messageId: msg.id, conversationId };
  } catch (e) {
    throw wrap(e);
  }
}

module.exports = { whatsappStatus, sendWhatsapp, reply };
