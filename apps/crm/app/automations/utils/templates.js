/** Hands a request typed on the list page over to the builder (session storage, read once). */
export const ASK_KEY = 'fudge.grow.automation.ask';

/** Ready-made automations. Steps are listed top to bottom; `on` puts a step on the Yes or No side of the last check. */
const T = (id, name, description, trigger, steps) => ({ id, name, description, trigger, steps });

export const TEMPLATES = [
  T('welcome-lead', 'Welcome a new lead', 'Email them, then remind the owner to call the next day.', ['trigger_lead_created', {}], [
    ['action_send_email', { to: 'customer', subject: 'Thanks for getting in touch', body: 'Hi,\n\nThanks for reaching out from {{lead.companyName}}. We have your details and someone from our team will call you shortly.\n\nTalk soon' }],
    ['utility_delay', { duration: 1, unit: 'days' }],
    ['action_create_task', { title: 'Call {{lead.companyName}}', dueInDays: 0, priority: 'high' }],
  ]),
  T('nexa-pricing', 'Let Nexa answer price questions', 'When a chat mentions price, Nexa replies and collects their details.', ['trigger_message_received', { keywords: 'price, pricing, quote, cost' }], [
    ['action_ai_chat', { goal: 'Answer their pricing question, find out what they need and their budget, get their email or phone number, and offer to book a call.' }],
    ['action_notify', { message: 'Nexa is talking to {{contact.firstName}} about pricing.' }],
  ]),
  T('won-handover', 'Hand a won deal to delivery', 'Create the project and tell the owner.', ['trigger_deal_won', {}], [
    ['action_create_project', { name: '{{deal.name}}' }],
    ['action_notify', { message: '{{deal.name}} is won. The project is ready in Work.' }],
  ]),
  T('big-deals', 'Watch big deals', 'Treat deals above a value differently when they reach negotiation.', ['trigger_deal_stage_changed', { toStage: 'negotiation' }], [
    ['condition_if_else', { match: 'all', rules: [{ field: 'deal.value', operator: 'greater_than', value: '100000' }] }],
    ['action_create_task', { title: 'Review terms for {{deal.name}}', dueInDays: 0, priority: 'high' }, 'yes'],
    ['action_add_note', { content: 'Moved to negotiation.' }, 'no'],
  ]),
  T('chat-follow-up', 'Follow up on chat enquiries', 'A task for the owner whenever a chat becomes a lead.', ['trigger_lead_linked', {}], [
    ['action_create_task', { title: 'Follow up on the chat with {{lead.companyName}}', dueInDays: 1, priority: 'high' }],
  ]),
  T('unhappy', 'Step in when a customer is unhappy', 'Tell the owner and add an urgent task.', ['trigger_sentiment_alert', {}], [
    ['action_notify', { message: '{{contact.name}} sounds unhappy. Please take a look.' }],
    ['action_create_task', { title: 'Speak to {{contact.name}}', dueInDays: 0, priority: 'high' }],
  ]),
];
