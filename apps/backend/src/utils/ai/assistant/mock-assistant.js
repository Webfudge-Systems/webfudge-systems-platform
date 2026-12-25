'use strict';

/**
 * Assistant answers for AI_PROVIDER=mock: picks a tool from keywords in the question, then
 * summarises the tool data. Local end-to-end runs only; real answers come from the model.
 */

const MARK = 'You are the Fudge OS assistant';

const toText = (c) => (typeof c === 'string' ? c : (c || []).map((b) => b.text || '').join('\n'));

function mockAssistant(req) {
  if (!String(req.system || '').includes(MARK)) return null;
  const last = (req.messages || [])[req.messages.length - 1];
  const blocks = Array.isArray(last?.content) ? last.content : [];
  const results = blocks.filter((b) => b.type === 'tool_result');
  if (results.length) {
    const lines = results.map((b) => {
      const m = String(b.content).match(/<tool_data tool="([^"]+)"[^>]*>\n([\s\S]*?)\n<\/tool_data>/);
      return m ? `${m[1]}: ${m[2].slice(0, 400)}` : String(b.content).slice(0, 200);
    });
    return { text: `Here is what I found (mock model):\n${lines.join('\n')}` };
  }
  const q = toText(last?.content).toLowerCase();
  const has = (name) => (req.tools || []).some((t) => t.name === name);
  const pick = (name, input = {}) => (has(name) ? { toolCalls: [{ name, input }] } : null);
  if (/invoice|overdue|payment/.test(q)) return pick('invoice__summary') || { text: 'I do not have access to invoices.' };
  if (/lead|convert/.test(q)) return pick('grow__leads_summary', { days: 30 }) || { text: 'I do not have access to leads.' };
  if (/deal|pipeline/.test(q)) return pick('grow__deals_pipeline') || { text: 'I do not have access to deals.' };
  if (/project/.test(q)) return pick('work__projects_status') || { text: 'I do not have access to projects.' };
  if (/task|todo|due/.test(q)) return pick('work__my_tasks') || { text: 'I do not have access to tasks.' };
  if (/date|today|day is/.test(q)) return pick('org__today');
  return { text: 'I can answer questions about your leads, deals, projects, tasks and invoices (mock model).' };
}

module.exports = { mockAssistant, MARK };
