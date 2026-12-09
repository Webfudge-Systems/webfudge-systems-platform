'use strict';

/**
 * Connect (C10): Meta's messaging window rules for Instagram DM + Messenger. Pure, no I/O.
 *  - Standard window: 24h after the contact's LAST inbound message (messaging_type RESPONSE).
 *  - HUMAN_AGENT tag: a human agent may reply up to 7 days after the last inbound message.
 *    Never used for AI / automated replies.
 *  - No inbound message yet (we cannot start a thread): closed.
 */
const HOUR = 3600000;
const STANDARD_MS = 24 * HOUR;
const HUMAN_AGENT_MS = 7 * 24 * HOUR;

/** @param {{lastInboundAt: Date|string|null, now?: Date, human?: boolean}} a */
function evaluateWindow({ lastInboundAt, now = new Date(), human = true }) {
  if (!lastInboundAt) return { open: false, mode: null, expiresAt: null, reason: 'no_inbound' };
  const last = new Date(lastInboundAt).getTime();
  const age = new Date(now).getTime() - last;
  if (age <= STANDARD_MS) return { open: true, mode: 'standard', messagingType: 'RESPONSE', tag: null, expiresAt: new Date(last + STANDARD_MS).toISOString(), humanAgentUntil: new Date(last + HUMAN_AGENT_MS).toISOString() };
  if (human && age <= HUMAN_AGENT_MS) return { open: true, mode: 'human_agent', messagingType: 'MESSAGE_TAG', tag: 'HUMAN_AGENT', expiresAt: new Date(last + HUMAN_AGENT_MS).toISOString() };
  return { open: false, mode: null, expiresAt: null, reason: human ? 'expired' : 'expired_automated' };
}

const WINDOW_TEXT = {
  no_inbound: 'This contact has not messaged you yet. Instagram and Messenger only allow replies to people who message first.',
  expired: 'The 7-day Meta messaging window for this conversation has closed. Wait for the contact to message you again.',
  expired_automated: "Meta's 24-hour messaging window has closed. Automated replies cannot be sent; a person can reply for up to 7 days using the human-agent tag.",
};

module.exports = { evaluateWindow, WINDOW_TEXT, STANDARD_MS, HUMAN_AGENT_MS };
