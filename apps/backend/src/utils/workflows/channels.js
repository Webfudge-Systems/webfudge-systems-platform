'use strict';

/**
 * Message channels for the "send WhatsApp" action. Same shape as utils/intake/channels.js and
 * utils/status-reports/channels.js: { key, label, available, reason?, send(...) }.
 * WhatsApp stays unavailable until the Gupshup adapters (Connect C4/C5) exist: send() throws
 * CHANNEL_UNAVAILABLE and the run history shows a failed step. Nothing is faked.
 */
const whatsapp = {
  key: 'whatsapp',
  label: 'WhatsApp',
  available: false,
  reason: 'WhatsApp sending is not available yet. It needs the Fudge Connect WhatsApp provider.',
  async send() {
    throw Object.assign(new Error(whatsapp.reason), { code: 'CHANNEL_UNAVAILABLE', retryable: false });
  },
};

const CHANNELS = { whatsapp };

module.exports = { CHANNELS, getChannel: (key) => CHANNELS[key] || null };
