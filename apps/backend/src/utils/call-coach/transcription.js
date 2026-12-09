'use strict';

/**
 * G18 call transcription provider interface. NO real speech-to-text vendor is chosen yet: only `mock` and
 * `none` exist. A vendor is added by writing another factory with this shape and wiring it into
 * createTranscriberFromEnv (see docs/CALL_COACH.md, "What you must decide").
 *
 *   transcriber = {
 *     name: string,
 *     configured: boolean,
 *     transcribe({ recordingUrl, language: 'auto'|'en'|'hi', call }) → Promise<{
 *       text: string,                                   // full transcript, "Agent: ..." / "Customer: ..." lines
 *       language: 'en'|'hi'|'mixed',
 *       durationSec: number|null,
 *       segments: [{ speaker: 'agent'|'customer'|null, start: sec, end: sec, text }],
 *       model?: string,
 *     }>
 *   }
 *
 * Speaker-labelled segments (diarization, or telephony dual-channel recordings with agent / customer on
 * separate channels) are what makes the talk ratio possible. If the vendor gives no speaker labels the
 * ratio is reported as unavailable; nothing is guessed.
 */

const SCRIPTS = {
  en: [
    ['agent', 'Hello, this is Priya calling from Webfudge. Am I speaking with Mr. Rao?'],
    ['customer', 'Yes, speaking.'],
    ['agent', 'Great. I am calling about the CRM you enquired about. What are you currently using for your sales team?'],
    ['customer', 'We use spreadsheets mostly. It is messy.'],
    ['agent', 'Our platform can track every lead and call in one place, with reminders for follow-ups.'],
    ['customer', 'Sounds useful but the price looks expensive for us.'],
    ['agent', 'I understand. We have a starter plan that fits small teams, and you only pay for the seats you use.'],
    ['customer', 'Okay. Can you send me the quote and a demo link tomorrow?'],
    ['agent', 'Sure, I will send the quote and schedule a demo for tomorrow. Thank you for your time!'],
    ['customer', 'Thanks, bye.'],
  ],
  hi: [
    ['agent', 'नमस्ते, मैं प्रिया वेबफज से बात कर रही हूँ। क्या मेरी बात राव जी से हो रही है?'],
    ['customer', 'हाँ, बोलिए।'],
    ['agent', 'आपकी सेल्स टीम अभी कौन सा सिस्टम इस्तेमाल करती है? आपकी ज़रूरत क्या है?'],
    ['customer', 'हम ज़्यादातर एक्सेल इस्तेमाल करते हैं।'],
    ['agent', 'हमारा प्लेटफ़ॉर्म हर लीड और कॉल एक जगह ट्रैक कर सकता है।'],
    ['customer', 'ठीक है, लेकिन यह थोड़ा महंगा लग रहा है।'],
    ['agent', 'मैं समझती हूँ, हमारा स्टार्टर प्लान छोटी टीमों के लिए है।'],
    ['customer', 'ठीक है, कल कोटेशन भेज दीजिए।'],
    ['agent', 'जी, मैं कल कोटेशन भेज दूँगी। धन्यवाद!'],
  ],
};

function layout(lines) {
  let t = 0;
  const segments = lines.map(([speaker, text]) => {
    const start = t;
    t += Math.max(2, Math.round(text.split(/\s+/).length * 0.45));
    return { speaker, start, end: t, text };
  });
  return { segments, durationSec: t };
}

const labelOf = (s) => (s === 'agent' ? 'Agent' : s === 'customer' ? 'Customer' : 'Speaker');
const toText = (segments) => segments.map((s) => `${labelOf(s.speaker)}: ${s.text}`).join('\n');

/** Deterministic, offline. Hindi when language is 'hi' or the recording URL contains "hindi". Never touches the network. */
function createMockTranscriber({ script } = {}) {
  return {
    name: 'mock',
    configured: true,
    calls: [],
    async transcribe({ recordingUrl, language = 'auto', call } = {}) {
      this.calls.push({ recordingUrl, language, callId: call?.id ?? null });
      if (!recordingUrl) throw new Error('No recording to transcribe.');
      const lang = language === 'hi' || (language === 'auto' && /hindi|[-_]hi\b/i.test(String(recordingUrl))) ? 'hi' : 'en';
      const { segments, durationSec } = layout(script?.[lang] || SCRIPTS[lang]);
      return { text: toText(segments), language: lang, durationSec, segments, model: 'mock-stt' };
    },
  };
}

/** Default when no vendor is set up: always fails with a clear, user-safe message. */
function createUnconfiguredTranscriber() {
  return {
    name: 'none',
    configured: false,
    async transcribe() {
      const err = new Error('Call transcription is not set up yet. Ask your Webfudge admin to connect a speech-to-text provider.');
      err.code = 'TRANSCRIPTION_NOT_CONFIGURED';
      err.status = 503;
      throw err;
    },
  };
}

/** CALL_TRANSCRIPTION_PROVIDER = mock | none (default). Tests always get the mock. */
function createTranscriberFromEnv(env = process.env) {
  const name = String(env.CALL_TRANSCRIPTION_PROVIDER || (env.NODE_ENV === 'test' ? 'mock' : 'none')).toLowerCase();
  if (name === 'mock') return createMockTranscriber();
  return createUnconfiguredTranscriber();
}

let current = null;
const getTranscriber = () => current || (current = createTranscriberFromEnv(process.env));
/** For tests: swap the transcriber. */
const setTranscriber = (t) => { current = t; };

module.exports = { createMockTranscriber, createUnconfiguredTranscriber, createTranscriberFromEnv, getTranscriber, setTranscriber, toText };
