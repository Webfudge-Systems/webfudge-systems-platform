'use strict';

/** AI_PROVIDER=mock answers for the Grow AI SDR (G12): deterministic extraction from the lead's latest message. No network. */
function mockGrowSdr(req) {
  const props = req.jsonSchema?.properties || {};
  if (!(props.intent && props.answers && props.slotChoice)) return null;
  const user = (req.messages || []).map((m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((b) => b.text || '').join('\n'))).join('\n');
  const latest = (user.split('LATEST MESSAGE:\n')[1] || '').trim();
  const current = (/CURRENT QUESTION KEY: (\S+)/.exec(user) || [])[1];
  const offered = (user.match(/^\d+\. /gm) || []).length && /OFFERED SLOTS:/.test(user);
  const out = (o) => JSON.stringify({ intent: 'other', confidence: 0.9, answers: [], slotChoice: 0, ack: '', ...o });
  if (/\b(human|person|agent|call me|representative)\b/i.test(latest)) return out({ intent: 'wants_human' });
  if (/\b(not interested|no thanks|stop)\b/i.test(latest)) return out({ intent: 'declined' });
  if (offered) {
    const m = /\b([1-9])\b/.exec(latest);
    if (m) return out({ intent: 'slot_choice', slotChoice: Number(m[1]) });
    if (/\b(none|no|neither)\b/i.test(latest)) return out({ intent: 'declined' });
    return out({ confidence: 0.3 });
  }
  if (/asdf|qwerty|\?\?\?/.test(latest)) return out({ confidence: 0.1 });
  if (/\?\s*$/.test(latest)) return out({ intent: 'question', confidence: 0.8 });
  if (current && current !== 'none' && latest) return out({ intent: 'answer', answers: [{ key: current, value: latest.slice(0, 300) }], ack: 'Thanks, noted.' });
  return out({ intent: 'other', ack: 'Great to hear from you.' });
}

module.exports = { mockGrowSdr };
