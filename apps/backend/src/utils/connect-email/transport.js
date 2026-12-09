'use strict';

/**
 * Connect (C12): outbound transport for "forwarding address" e-mail channels (inbound arrives by webhook, so the
 * reply needs its own sender). Mailbox channels (Gmail / Outlook) send through the G9 provider adapters instead.
 *
 *  - mock (DEFAULT): records calls in memory, never touches the network. Used in every test and until a sender is configured.
 *  - resend: plain fetch against api.resend.com, only with EMAIL_OUTBOUND_MODE=resend + RESEND_API_KEY. NOT exercised by any test:
 *    verify with a real domain before relying on it (the sending domain must be verified in Resend: SPF + DKIM).
 * Contract: send({ from, fromName, to[], subject, text, html, messageId, inReplyTo, references }) -> { providerMessageId }.
 */
class EmailTransportError extends Error {
  constructor(message, { transient = false, status = 502 } = {}) {
    super(message);
    this.name = 'EmailTransportError';
    this.transient = transient;
    this.status = status;
  }
}

function createMockTransport() {
  const calls = [];
  let seq = 0;
  return {
    mode: 'mock',
    calls,
    reset() { calls.length = 0; },
    async send(req) {
      calls.push({ ...req });
      if (req.to.some((a) => a.startsWith('bounce@'))) throw new EmailTransportError('Mailbox unavailable', { transient: false });
      if (req.to.some((a) => a.startsWith('flaky@')) && !calls.some((c, i) => i < calls.length - 1 && c.to.some((a) => a.startsWith('flaky@')))) throw new EmailTransportError('Temporary failure', { transient: true });
      seq += 1;
      return { providerMessageId: `mock-email-${seq}` };
    },
  };
}

function createResendTransport({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  return {
    mode: 'resend',
    async send({ from, fromName, to, subject, text, html, messageId, inReplyTo, references }) {
      if (!env.RESEND_API_KEY) throw new EmailTransportError('RESEND_API_KEY is not set', { transient: false });
      let res;
      try {
        res = await fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: fromName ? `${String(fromName).replace(/["<>\\]/g, '')} <${from}>` : from, to, subject, text, html,
            headers: { 'Message-ID': `<${messageId}>`, ...(inReplyTo ? { 'In-Reply-To': `<${inReplyTo}>` } : {}), ...(references ? { References: references } : {}) },
          }),
        });
      } catch (e) {
        throw new EmailTransportError(`E-mail provider unreachable: ${e.message}`, { transient: true });
      }
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new EmailTransportError(j?.message || `E-mail provider error (${res.status})`, { transient: res.status >= 500 || res.status === 429, status: res.status });
      return { providerMessageId: j.id || messageId };
    },
  };
}

let override = null;
let mock = null;
/** Test hook. */
const setTransport = (t) => { override = t || null; };
function getTransport() {
  if (override) return override;
  if (String(process.env.EMAIL_OUTBOUND_MODE || '').toLowerCase() === 'resend') return createResendTransport();
  return (mock = mock || createMockTransport());
}

module.exports = { EmailTransportError, createMockTransport, createResendTransport, getTransport, setTransport };
