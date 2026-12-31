'use strict';

/**
 * Assistant answers for AI_PROVIDER=mock: picks a tool from keywords in the question, then
 * summarises the tool data. Local end-to-end runs only; real answers come from the model.
 */

const MARK = 'You are the Fudge OS assistant';

const toText = (c) => (typeof c === 'string' ? c : (c || []).map((b) => b.text || '').join('\n'));

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pairs = (o) => Object.entries(o || {}).filter(([, v]) => v);

const prepared = (what) => (d) => (d.status === 'awaiting_confirmation' ? `I have prepared that ${what}. Check the card and press Confirm when it looks right, nothing is created until you do.` : d.error ? `I could not prepare that: ${d.error}` : `That ${what} was already confirmed.`);

/** Plain-language summaries so local runs read like the real model, not like JSON. */
const SUMMARISE = {
  'grow.leads_summary': (d) => {
    const bits = pairs(d.byStatus).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(', ');
    return `You got ${plural(d.created, 'new lead')} in that period, and ${d.convertedOfCreated} of them converted (${d.conversionRatePercent}%).${bits ? `\n\nBy stage: ${bits}.` : ''}`;
  },
  'grow.find_leads': (d) => `I found ${plural(d.total, 'lead')}.${(d.leads || []).slice(0, 5).map((l) => `\n- ${l.company} (${String(l.status).toLowerCase()})`).join('')}`,
  'grow.deals_pipeline': (d) => `You have ${plural(d.openTotal?.count ?? 0, 'open deal')} worth about ${d.openTotal?.value ?? 0} in the pipeline.`,
  'work.projects_status': (d) => `There ${d.totalMatching === 1 ? 'is' : 'are'} ${plural(d.totalMatching, 'project')}.${(d.projects || []).slice(0, 6).map((p) => `\n- **${p.name}**${p.tasks ? `: ${p.tasks.done ?? 0} of ${p.tasks.total ?? 0} tasks done` : ''}`).join('')}`,
  'work.my_tasks': (d) =>
    d.openCount
      ? `You have ${plural(d.openCount, 'open task')}: ${d.overdueCount} overdue and ${d.dueWithin7DaysCount} due in the next week.${(d.tasks || []).slice(0, 5).map((x) => `\n- ${x.name}${x.due ? ` (due ${String(x.due).slice(0, 10)})` : ''}`).join('')}`
      : 'Nothing open on your list right now.',
  'invoice.summary': (d) => `You have ${plural(d.invoiceCount, 'invoice')} in that period. ${d.outstandingBalance} is outstanding, and ${plural(d.overdue?.count ?? 0, 'invoice')} (${d.overdue?.amount ?? 0}) ${(d.overdue?.count ?? 0) === 1 ? 'is' : 'are'} overdue.`,
  'invoice.find_invoices': (d) => `I found ${plural(d.total, 'invoice')}.${(d.invoices || []).slice(0, 5).map((i) => `\n- ${i.number} for ${i.customer || 'a customer'}: ${i.balanceDue} due`).join('')}`,
  'grow.create_lead': prepared('lead'),
  'grow.create_contact': prepared('contact'),
  'grow.create_automation': prepared('automation'),
  'grow.automations': (d) => ((d.automations || []).length ? `You have ${plural(d.total, 'automation')}:${d.automations.map((a) => `\n- ${a.name} (${a.on ? 'on' : 'off'})`).join('')}` : 'There are no automations yet.'),
  'work.create_project': prepared('project'),
  'work.team_capacity': (d) => `This week:${(d.people || []).map((p) => `\n- ${p.name}: ${p.weeks[0]?.percent ?? 0}% planned`).join('')}`,
  'connect.chats': (d) => ((d.chats || []).length ? `${plural(d.total, 'open chat')}:${d.chats.slice(0, 5).map((c) => `\n- ${c.customer}: ${c.lastMessage || ''}`).join('')}` : 'No customer is waiting right now.'),
  'work.create_task': prepared('task'),
  'invoice.create_draft': prepared('draft invoice'),
  'people.my_leave': (d) => `You have ${(d.balances || []).filter((b) => b.available != null).map((b) => `${b.available} days of ${b.name.toLowerCase()}`).join(', ') || 'no leave types set up'}.`,
  'people.who_is_away': (d) => ((d.away || []).length ? `Away in that period:${d.away.map((a) => `\n- ${a.name}: ${a.from}${a.to !== a.from ? ` to ${a.to}` : ''}`).join('')}` : 'Nobody is away in that period.'),
  'people.policy_search': (d) => ((d.policies || []).length ? d.policies.map((p) => `**${p.title}**\n${p.excerpt}`).join('\n\n') : 'I could not find a policy about that.'),
  'people.headcount': (d) => `You have ${plural(d.total, 'employee')}.`,
  'people.request_leave': prepared('leave request'),
  'org.today': (d) => `Today is ${d.localDate || 'today'}.`,
};

function summarise(name, body) {
  try {
    const fn = SUMMARISE[name];
    return fn ? fn(JSON.parse(body)) : null;
  } catch (_) {
    return null;
  }
}

function mockAssistant(req) {
  if (!String(req.system || '').includes(MARK)) return null;
  const last = (req.messages || [])[req.messages.length - 1];
  const blocks = Array.isArray(last?.content) ? last.content : [];
  const results = blocks.filter((b) => b.type === 'tool_result');
  if (results.length) {
    const parts = results.map((b) => {
      const m = String(b.content).match(/<tool_data tool="([^"]+)"[^>]*>\n([\s\S]*?)\n<\/tool_data>/);
      return (m && summarise(m[1], m[2])) || 'I looked it up but could not read the result clearly.';
    });
    return { text: parts.join('\n\n') };
  }
  const q = toText(last?.content).replace(/^\[Context:[^\n]*\]\s*/, '').toLowerCase();
  const has = (name) => (req.tools || []).some((t) => t.name === name);
  const pick = (name, input = {}) => (has(name) ? { toolCalls: [{ name, input }] } : null);
  if (/^(hi|hello|hey|yo|good (morning|afternoon|evening))( there| fudge( os| ai)?)?[\s!.,]*$/.test(q.trim())) return { text: 'Hi! What would you like to get done today? I can look things up across your apps, for example your leads, projects, tasks or invoices.' };
  if (/how are you|who are you|what are you/.test(q)) return { text: "I'm an AI assistant built into your workspace. I can look through your apps and tell you what is going on. What do you need?" };
  if (/(list|agenda|plan).*(today)|today.*(list|agenda|plan)|what.*(on|for).*today/.test(q)) return pick('work__my_tasks') || { text: 'I cannot see your tasks, but tell me what you want to look at.' };
  if (/who.*(away|leave|off)/.test(q)) return pick('people__who_is_away') || { text: 'I do not have access to People.' };
  if (/leave|holiday balance/.test(q)) return pick('people__my_leave') || { text: 'I do not have access to your leave.' };
  if (/polic/.test(q)) return pick('people__policy_search', { query: q.replace(/[^a-z0-9 ]/g, ' ').slice(0, 100) }) || { text: 'I do not have access to policies.' };
  if (/headcount|how many (people|employees)/.test(q)) return pick('people__headcount') || { text: 'I do not have access to that.' };
  const said = toText(last?.content).replace(/^\[Context:[^\n]*\]\s*/, '');
  if (/automation|automate|whenever|^when (a|an|the|someone)/.test(q)) return /list|which|show/.test(q) ? pick('grow__automations') : pick('grow__create_automation', { description: said }) || { text: 'I do not have access to automations.' };
  if (/hiring|start a project|create a project|new project/.test(q)) return pick('work__create_project', /hir/.test(q) ? { name: 'Hiring plan', tasks: ['Write the job post', 'Shortlist candidates', 'Hold interviews', 'Make the offer'].map((name) => ({ name })) } : { name: said.replace(/^.*?project\s*(called|named|for)?\s*/i, '') || 'New project' }) || { text: 'I do not have access to projects.' };
  if (/capacity|who is free/.test(q)) return pick('work__team_capacity') || { text: 'I do not have access to capacity.' };
  if (/chats?|waiting for (a|an) (reply|answer)/.test(q)) return pick('connect__chats', { status: 'open' }) || { text: 'I do not have access to chats.' };
  if (/invoice|overdue|payment/.test(q)) return pick('invoice__summary') || { text: 'I do not have access to invoices.' };
  const named = q.match(/(?:add|create|new|make)\s+(?:a\s+)?(lead|task)(?:\s+(?:called|named|for|to))?\s+(.+)/);
  if (named) {
    const raw = toText(last?.content).replace(/^\[Context:[^\n]*\]\s*/, '').match(/(?:called|named|for|to)\s+(.+)/i);
    const title = (raw ? raw[1] : named[2]).replace(/[.!]+$/, '').trim();
    return named[1] === 'lead' ? pick('grow__create_lead', { companyName: title }) : pick('work__create_task', { name: title });
  }
  if (/lead|convert/.test(q)) return pick('grow__leads_summary', { days: 30 }) || { text: 'I do not have access to leads.' };
  if (/deal|pipeline/.test(q)) return pick('grow__deals_pipeline') || { text: 'I do not have access to deals.' };
  if (/project/.test(q)) return pick('work__projects_status') || { text: 'I do not have access to projects.' };
  if (/task|todo|due/.test(q)) return pick('work__my_tasks') || { text: 'I do not have access to tasks.' };
  if (/date|today|day is/.test(q)) return pick('org__today');
  return { text: 'I can help with your leads, deals, projects, tasks and invoices. What would you like to know?' };
}

module.exports = { mockAssistant, MARK };
