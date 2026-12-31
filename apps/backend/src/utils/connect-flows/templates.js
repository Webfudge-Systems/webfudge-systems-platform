'use strict';

/** Connect (C13): starter flows. Plain graphs; the builder loads them as a draft the admin then edits. */
const n = (id, type, x, y, config = {}) => ({ id, type, position: { x, y }, config });
const e = (source, target, sourceHandle) => ({ id: `${source}-${sourceHandle || 'out'}-${target}`, source, target, ...(sourceHandle ? { sourceHandle } : {}) });

const leadQualification = {
  key: 'lead_qualification', name: 'Lead qualification', description: 'Greets the visitor, asks name, email and company, qualifies by need and budget, creates the lead (and a deal for big budgets) in Grow.',
  trigger: { type: 'first_message', config: {} },
  graph: {
    nodes: [
      n('start', 'start', 0, 0),
      n('hello', 'message', 0, 120, { text: 'Hi! Thanks for reaching out. I will ask a few quick questions so the right person can help you.' }),
      n('name', 'question', 0, 240, { text: 'What is your name?', variable: 'name', validate: 'text', saveTo: { entity: 'contact', field: 'fullName' } }),
      n('email', 'question', 0, 360, { text: 'Nice to meet you, {{name}}. What is your email address?', variable: 'email', validate: 'email', saveTo: { entity: 'contact', field: 'email' } }),
      n('company', 'question', 0, 480, { text: 'Which company are you with?', variable: 'company', validate: 'text', saveTo: { entity: 'contact', field: 'companyName' } }),
      n('need', 'buttons', 0, 600, { text: 'What are you looking for?', variable: 'need', options: [{ id: 'crm', title: 'CRM' }, { id: 'inbox', title: 'Shared inbox' }, { id: 'other', title: 'Something else' }] }),
      n('budget', 'question', 0, 720, { text: 'What is your approximate monthly budget in rupees?', variable: 'budget', validate: 'number', retryText: 'Please enter the budget as a number, for example 25000.' }),
      n('big', 'condition', 0, 840, { branches: [{ id: 'big', label: 'Budget 50,000 or more', match: 'all', rules: [{ kind: 'var', name: 'budget', op: 'gte', value: 50000 }] }] }),
      n('deal', 'create_lead_deal', -200, 980, { createDeal: true, dealName: 'Chat: {{company}}', dealValue: '{{budget}}' }),
      n('hand', 'assign', -200, 1100, { message: 'Thanks, {{name}}! A senior teammate will message you shortly.' }),
      n('lead', 'create_lead_deal', 200, 980, { createDeal: false }),
      n('thanks', 'end', 200, 1100, { text: 'Thanks, {{name}}! We will get back to you by email soon.' }),
    ],
    edges: [e('start', 'hello'), e('hello', 'name'), e('name', 'email'), e('email', 'company'), e('company', 'need'), e('need', 'budget', 'crm'), e('need', 'budget', 'inbox'), e('need', 'budget', 'other'),
      e('budget', 'big'), e('big', 'deal', 'big'), e('big', 'lead', 'else'), e('deal', 'hand'), e('lead', 'thanks')],
  },
};

const booking = {
  key: 'booking', name: 'Booking', description: 'Collects the service and preferred time, creates a lead and shares your booking link.',
  trigger: { type: 'keyword', config: { keywords: ['book', 'appointment', 'demo'] } },
  graph: {
    nodes: [
      n('start', 'start', 0, 0),
      n('service', 'buttons', 0, 120, { text: 'What would you like to book?', variable: 'service', options: [{ id: 'demo', title: 'Product demo' }, { id: 'call', title: 'Intro call' }, { id: 'visit', title: 'Site visit' }] }),
      n('when', 'question', 0, 240, { text: 'When would suit you? (for example Tuesday afternoon)', variable: 'when', validate: 'text' }),
      n('phone', 'question', 0, 360, { text: 'What is the best phone number to reach you?', variable: 'phone', validate: 'phone', saveTo: { entity: 'contact', field: 'phone' } }),
      n('lead', 'create_lead_deal', 0, 480, { createDeal: false }),
      n('done', 'end', 0, 600, { text: 'Got it: {{service}}, {{when}}. Pick an exact slot at https://example.com/book (replace with your booking link) and we will confirm.' }),
    ],
    edges: [e('start', 'service'), e('service', 'when', 'demo'), e('service', 'when', 'call'), e('service', 'when', 'visit'), e('when', 'phone'), e('phone', 'lead'), e('lead', 'done')],
  },
};

const faq = {
  key: 'faq', name: 'FAQ', description: 'Answers common questions from a menu and hands over to an agent when needed.',
  trigger: { type: 'keyword', config: { keywords: ['help', 'faq', 'menu'] } },
  graph: {
    nodes: [
      n('start', 'start', 0, 0),
      n('menu', 'buttons', 0, 120, { text: 'How can I help?', style: 'list', variable: 'topic', options: [{ id: 'hours', title: 'Opening hours' }, { id: 'pricing', title: 'Pricing' }, { id: 'where', title: 'Location' }, { id: 'human', title: 'Talk to a person' }] }),
      n('hours', 'message', -300, 260, { text: 'We are open Monday to Friday, 9am to 6pm.' }),
      n('pricing', 'message', -100, 260, { text: 'Plans start at a flat monthly price per team. See our pricing page for details.' }),
      n('where', 'message', 100, 260, { text: 'We are based in India and work with customers everywhere.' }),
      n('human', 'assign', 300, 260, { message: 'Connecting you with a teammate.' }),
    ],
    edges: [e('start', 'menu'), e('menu', 'hours', 'hours'), e('menu', 'pricing', 'pricing'), e('menu', 'where', 'where'), e('menu', 'human', 'human'), e('hours', 'menu'), e('pricing', 'menu'), e('where', 'menu')],
  },
};

const orderStatus = {
  key: 'order_status', name: 'Order status', description: 'Asks for an order number and looks it up with an API call. Replace the example URL with your own.',
  trigger: { type: 'keyword', config: { keywords: ['order', 'track', 'status'] } },
  graph: {
    nodes: [
      n('start', 'start', 0, 0),
      n('ask', 'question', 0, 120, { text: 'Please send your order number.', variable: 'order', validate: 'text' }),
      n('api', 'api_call', 0, 240, { method: 'GET', url: 'https://api.example.com/orders/{{order}}', saveAs: 'result', responsePath: 'status' }),
      n('found', 'condition', 0, 360, { branches: [{ id: 'found', label: 'Status found', match: 'all', rules: [{ kind: 'var', name: 'result', op: 'exists' }] }] }),
      n('ok', 'end', -150, 500, { text: 'Order {{order}} is: {{result}}.' }),
      n('nf', 'assign', 150, 500, { message: 'I could not find that order. A teammate will check for you.' }),
    ],
    edges: [e('start', 'ask'), e('ask', 'api'), e('api', 'found'), e('api', 'nf', 'error'), e('found', 'ok', 'found'), e('found', 'nf', 'else')],
  },
};

const aiAssistant = {
  key: 'ai_assistant', name: 'Nexa takes the chat', description: 'Greets the visitor and asks what they need, then Fudge Nexa carries on the chat like a teammate. A person gets it when Nexa is not sure.',
  trigger: { type: 'first_message', config: {} },
  graph: {
    nodes: [
      n('start', 'start', 0, 0),
      n('need', 'question', 0, 120, { text: 'Hi {{contact.firstName}}, thanks for writing in! What can we help you with?', variable: 'need', validate: 'text' }),
      n('person', 'condition', 0, 260, { branches: [
        { id: 'human', label: 'Wants a person', match: 'any', rules: [{ kind: 'var', name: 'need', op: 'contains', value: 'person' }, { kind: 'var', name: 'need', op: 'contains', value: 'human' }, { kind: 'var', name: 'need', op: 'contains', value: 'call me' }] },
        { id: 'price', label: 'Asks about price', match: 'any', rules: [{ kind: 'var', name: 'need', op: 'contains', value: 'price' }, { kind: 'var', name: 'need', op: 'contains', value: 'cost' }, { kind: 'var', name: 'need', op: 'contains', value: 'quote' }] },
      ] }),
      n('hand', 'assign', -320, 420, { message: 'Of course. A teammate will be with you shortly.' }),
      n('sales', 'ai_agent', 0, 420, { goal: 'Answer their pricing question, find out what they need and their budget, get their email or phone number, and offer to book a call.' }),
      n('help', 'ai_agent', 320, 420, { goal: 'Answer their question. If they could become a customer, find out what they need and get their name and email or phone number.' }),
    ],
    edges: [e('start', 'need'), e('need', 'person'), e('person', 'hand', 'human'), e('person', 'sales', 'price'), e('person', 'help', 'else')],
  },
};

const TEMPLATES = [aiAssistant, leadQualification, booking, faq, orderStatus];
module.exports = { TEMPLATES, byKey: (k) => TEMPLATES.find((t) => t.key === k) || null };
