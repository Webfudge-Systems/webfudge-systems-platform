'use strict';

/** AI_PROVIDER=mock answers for the Connect AI agent (C14): keyword overlap between the question and the snippets. */
const STOP = new Set(['what', 'which', 'when', 'where', 'does', 'have', 'with', 'your', 'this', 'that', 'from', 'about', 'can', 'the', 'you', 'are', 'for', 'and', 'how', 'kya', 'hai', 'aap', 'mujhe', 'please', 'tell', 'much']);
const words = (t) => (String(t).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter((w) => !STOP.has(w));

function mockConnectAgent(req) {
  const props = req.jsonSchema?.properties || {};
  const user = (req.messages || []).map((m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((b) => b.text || '').join('\n'))).join('\n');
  if (props.answerable && props.sourceIds) {
    const question = (user.split('LATEST VISITOR MESSAGE:\n')[1] || '').trim();
    const know = (user.split('KNOWLEDGE:\n')[1] || '').split('\n\nCONVERSATION:')[0];
    const snippets = [...know.matchAll(/\[S(\d+)\] ([^\n]*)\n([\s\S]*?)(?=\n\[S\d+\] |$)/g)].map((m) => ({ id: Number(m[1]), text: m[3].trim() }));
    const qw = [...new Set(words(question))];
    let best = null;
    for (const s of snippets) {
      const sw = new Set(words(s.text));
      const hit = qw.filter((w) => sw.has(w)).length;
      if (!best || hit > best.hit) best = { ...s, hit };
    }
    const ok = best && qw.length && best.hit / qw.length >= 0.5;
    const phone = (question.match(/\+?\d[\d\s-]{8,14}\d/) || [''])[0];
    const email = (question.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [''])[0];
    const name = (question.match(/(?:my name is|i am|mera naam)\s+([A-Za-z]+(?: [A-Za-z]+)?)/i) || [])[1] || '';
    return JSON.stringify({
      answerable: Boolean(ok), confidence: ok ? 0.92 : 0.2,
      answer: ok ? (best.text.split('\nA: ')[1] || best.text).slice(0, 400) : '',
      sourceIds: ok ? [best.id] : [], wantsBooking: /\b(book|appointment|demo|schedule)\b/i.test(question),
      lead: { name, phone, email, need: /need|want|looking|chahiye/i.test(question) ? question.slice(0, 200) : '' },
    });
  }
  if (props.summary && props.wants && props.missing) {
    const lines = (user.split('CONVERSATION:\n')[1] || '').split('\n').filter((l) => l.startsWith('Visitor:'));
    const last = (lines.slice(-1)[0] || '').replace(/^Visitor:\s*/, '');
    return JSON.stringify({ summary: `Customer asked: ${last || 'a question'}.`, wants: last || 'unknown', answered: 'See the thread for what the assistant already replied.', missing: 'Not covered by the knowledge base; needs a person.' });
  }
  return null;
}

module.exports = { mockConnectAgent };
