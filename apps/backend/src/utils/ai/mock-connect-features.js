'use strict';

/** AI_PROVIDER=mock answers for the Connect AI features (C15): summary, sentiment, campaign writer. */
const text = (req) => (req.messages || []).map((m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((b) => b.text || '').join('\n'))).join('\n');

function mockConnectFeatures(req) {
  const props = req.jsonSchema?.properties || {};
  const user = text(req);
  if (props.variants) {
    const goal = (user.match(/GOAL: (.*)/) || [])[1] || 'our update';
    const langs = ((user.match(/in each of these languages: (.*)/) || [])[1] || 'en').split(';').map((s) => s.trim().split(' ')[0]);
    const count = Number((user.match(/Write (\d+) distinct/) || [])[1]) || 1;
    const body = {
      en: (n) => `Hi {{1}}, ${goal.replace(/[.!]+$/, '')}. Reply to this message to know more (option ${n + 1}).`,
      hi: (n) => `नमस्ते {{1}}, ${goal.replace(/[.!]+$/, '')}. अधिक जानने के लिए इस संदेश का जवाब दें (विकल्प ${n + 1})।`,
      hinglish: (n) => `Namaste {{1}}, ${goal.replace(/[.!]+$/, '')}. Aur jaanne ke liye is message ka reply karein (option ${n + 1}).`,
    };
    return JSON.stringify({ variants: langs.flatMap((l) => Array.from({ length: count }, (_, n) => ({ language: l, body: (body[l] || body.en)(n), variableExamples: ['Asha'] }))) });
  }
  if (props.sentiment && props.urgent) {
    const lastCustomer = (user.split('\n').filter((l) => l.startsWith('Customer:')).slice(-1)[0] || '').toLowerCase();
    const neg = /(worst|refund|angry|bakwas|complaint|scam|cancel|shikayat|not happy)/.test(lastCustomer);
    return JSON.stringify({ sentiment: neg ? 'negative' : /thank|great|dhanyavad/.test(lastCustomer) ? 'positive' : 'neutral', urgent: /(urgent|immediately|turant|legal)/.test(lastCustomer), reason: neg ? 'The customer is frustrated.' : 'No strong emotion.' });
  }
  if (props.summary && props.keyPoints) {
    const lines = (user.split('CONVERSATION:\n')[1] || '').split('\n').filter((l) => l.startsWith('Customer:'));
    const last = (lines.slice(-1)[0] || '').replace(/^Customer:\s*/, '');
    return JSON.stringify({ summary: `The customer wrote ${lines.length} message(s). Latest: ${last || 'n/a'}`, keyPoints: lines.slice(-3).map((l) => l.replace(/^Customer:\s*/, '').slice(0, 120)), nextStep: 'Reply to the latest customer message.' });
  }
  return null;
}

module.exports = { mockConnectFeatures };
