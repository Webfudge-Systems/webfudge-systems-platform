'use strict';

/** G18 pure helpers: talk ratio, script score, normalising the model's answer. No I/O. */

/** Default sales-call script. An org-specific script is a later decision (see docs/CALL_COACH.md). */
const DEFAULT_SCRIPT = [
  { key: 'greeting', label: 'Greeted the customer and confirmed who is on the line' },
  { key: 'intro', label: 'Said who is calling and from which company' },
  { key: 'discovery', label: 'Asked about the customer\'s current setup or need' },
  { key: 'value', label: 'Explained how the product helps with that need' },
  { key: 'objection_handling', label: 'Responded to the customer\'s concerns (or none were raised)' },
  { key: 'next_step', label: 'Agreed a clear next step' },
  { key: 'closing', label: 'Closed politely' },
];

const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

/**
 * Talk / listen split from speaker-labelled segments, by speaking time (falls back to words when timings are
 * missing). Returns null when there are no agent / customer labels: the ratio is then "not available".
 */
function talkStats(segments) {
  const rows = (Array.isArray(segments) ? segments : []).filter((s) => s && (s.speaker === 'agent' || s.speaker === 'customer'));
  if (!rows.length) return null;
  const weight = (s) => {
    const d = Number(s.end) - Number(s.start);
    return Number.isFinite(d) && d > 0 ? d : str(s.text, 5000).split(/\s+/).filter(Boolean).length;
  };
  const agent = rows.filter((s) => s.speaker === 'agent').reduce((n, s) => n + weight(s), 0);
  const customer = rows.filter((s) => s.speaker === 'customer').reduce((n, s) => n + weight(s), 0);
  const total = agent + customer;
  if (!total) return null;
  const agentPct = Math.round((agent / total) * 100);
  return { agentPct, customerPct: 100 - agentPct, longestAgentMonologueSec: Math.round(Math.max(0, ...rows.filter((s) => s.speaker === 'agent').map((s) => Number(s.end) - Number(s.start) || 0))) };
}

/** Rep talk share above 70% is flagged; 40–60% is the usual target for discovery calls. */
function talkHint(stats) {
  if (!stats) return null;
  if (stats.agentPct > 70) return 'You did most of the talking. Ask more open questions and let the customer finish.';
  if (stats.agentPct < 30) return 'The customer did most of the talking. Make sure you also explain the value clearly.';
  return null;
}

/** Share of script steps covered, 0–100. Steps the model did not mention count as not covered. */
function scriptScore(checklist, script = DEFAULT_SCRIPT) {
  const covered = new Map((checklist || []).map((c) => [c.key, !!c.covered]));
  const items = script.map((s) => ({ key: s.key, label: s.label, covered: covered.get(s.key) === true }));
  const score = items.length ? Math.round((items.filter((i) => i.covered).length / items.length) * 100) : 0;
  return { score, items };
}

/** Clamp and trim the model's answer into what we store. */
function normalizeCoach(o, { script = DEFAULT_SCRIPT } = {}) {
  const { score, items } = scriptScore(o.checklist, script);
  return {
    summary: str(o.summary, 900),
    sentiment: ['positive', 'neutral', 'negative'].includes(o.sentiment) ? o.sentiment : 'neutral',
    objections: (o.objections || []).slice(0, 8).map((x) => ({ text: str(x.text, 200), handled: !!x.handled, response: str(x.response, 300) })).filter((x) => x.text),
    nextSteps: (o.nextSteps || []).slice(0, 6).map((x) => ({ title: str(x.title, 140), owner: x.owner === 'customer' ? 'customer' : 'agent', dueInDays: Math.min(60, Math.max(0, parseInt(x.dueInDays, 10) || 1)) })).filter((x) => x.title),
    scriptScore: score,
    checklist: items,
    coaching: (o.coaching || []).slice(0, 4).map((x) => str(x, 240)).filter(Boolean),
  };
}

module.exports = { DEFAULT_SCRIPT, talkStats, talkHint, scriptScore, normalizeCoach };
