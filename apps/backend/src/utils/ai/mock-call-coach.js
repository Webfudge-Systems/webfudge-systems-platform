'use strict';

/**
 * AI_PROVIDER=mock answers for grow.call_coach (G18). Keyword rules over the transcript, English and Hindi
 * (Devanagari) / Hinglish, so call coaching can be tried end to end and tested with no API key or network.
 */

const OBJECTION = /(expensive|costly|too much|budget|price|mehenga|mehnga|महंगा|महंगी|बजट|not now|later|baad mein|बाद में|already (use|have)|competitor|think about it)/i;
const NEGATIVE = /(not interested|stop calling|waste|frustrat|unhappy|नहीं चाहिए|परेशान)/i;
const POSITIVE = /(sounds (useful|good)|great|interested|love|ठीक है|अच्छा|बढ़िया)/i;
const NEXT = /(send (you |me )?(the )?(a )?(quote|proposal|details|brochure|demo)|schedule|demo|follow.?up|call (you )?back|कोटेशन|भेज|डेमो|कल)/i;
const STEP_RULES = {
  greeting: /(hello|hi\b|good (morning|afternoon|evening)|namaste|नमस्ते)/i,
  intro: /(calling from|speaking from|my name is|this is \w+|से बात कर)/i,
  discovery: /(what (are|do) you|currently|requirement|looking for|kya chahiye|ज़रूरत|जरूरत|इस्तेमाल करती)/i,
  value: /(our (platform|product|plan)|we can|helps?|feature|हमारा|कर सकता)/i,
  next_step: NEXT,
  closing: /(thank|thanks|धन्यवाद|शुक्रिया)/i,
};

function userText(req) {
  return (req.messages || [])
    .map((m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((b) => b.text || '').join('\n')))
    .join('\n');
}

function mockCallCoach(req) {
  const props = req.jsonSchema?.properties || {};
  if (!(props.checklist && props.nextSteps && props.objections)) return null;
  const text = userText(req);
  const hindi = /Output language: Hindi/.test(text);
  const steps = [...(text.split('Script steps (key: what it means):\n')[1] || '').split('\n\nTranscript:')[0].matchAll(/^- (\w+):/gm)].map((m) => m[1]);
  const transcript = text.split('\n\nTranscript:\n')[1] || '';
  const lines = transcript.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(Agent|Customer|Speaker):\s*(.*)$/);
    return { who: m ? m[1].toLowerCase() : 'speaker', text: m ? m[2] : l };
  });
  const customer = lines.filter((l) => l.who !== 'agent');

  const objections = [];
  lines.forEach((l, i) => {
    if (l.who === 'agent' || !OBJECTION.test(l.text)) return;
    const reply = lines.slice(i + 1).find((x) => x.who === 'agent');
    objections.push({ text: l.text.slice(0, 200), handled: Boolean(reply), response: reply ? reply.text.slice(0, 300) : '' });
  });

  const nextSteps = [];
  for (const l of lines) {
    if (!NEXT.test(l.text) || nextSteps.length >= 4) continue;
    const sentence = (l.text.split(/(?<=[.?!।])\s+/).find((s) => NEXT.test(s)) || l.text).replace(/[.!।]+$/, '').slice(0, 100);
    if (nextSteps.some((n) => n.title === sentence)) continue;
    nextSteps.push({ title: sentence, owner: l.who === 'customer' ? 'customer' : 'agent', dueInDays: /tomorrow|कल/i.test(l.text) ? 1 : /next week/i.test(l.text) ? 7 : 2 });
  }

  const customerText = customer.map((l) => l.text).join(' ');
  const sentiment = NEGATIVE.test(customerText) ? 'negative' : POSITIVE.test(customerText) ? 'positive' : 'neutral';
  const checklist = steps.map((key) => ({
    key,
    covered: key === 'objection_handling' ? objections.every((o) => o.handled) : STEP_RULES[key] ? lines.some((l) => (key === 'next_step' || l.who === 'agent') && STEP_RULES[key].test(l.text)) : false,
  }));
  const coaching = [];
  if (objections.some((o) => !o.handled)) coaching.push(hindi ? 'ग्राहक की आपत्ति का जवाब ज़रूर दें।' : 'Respond to every concern the customer raises before moving on.');
  if (!nextSteps.length) coaching.push(hindi ? 'कॉल के अंत में अगला कदम तय करें।' : 'End the call with a clear, dated next step.');

  return JSON.stringify({
    summary: hindi
      ? `ग्राहक से बातचीत हुई। ${objections.length} आपत्ति और ${nextSteps.length} अगले कदम मिले।`
      : `Spoke with the customer. ${objections.length} concern${objections.length === 1 ? '' : 's'} raised and ${nextSteps.length} follow-up${nextSteps.length === 1 ? '' : 's'} agreed.`,
    sentiment,
    objections: objections.slice(0, 8),
    nextSteps,
    checklist,
    coaching,
  });
}

module.exports = { mockCallCoach };
