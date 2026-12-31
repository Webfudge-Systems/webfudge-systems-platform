'use strict';

/** Offline stand-in for the P6 workflow draft (no AI key needed locally / in tests). */
function mockWorkflowDraft(req) {
  const props = req.jsonSchema?.properties || {};
  if (!(props.trigger && props.steps)) return null;
  const said = (req.messages || []).map((m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((b) => b.text || '').join('\n'))).join('\n');
  const [before, change] = said.split('\n\nCHANGE:\n');
  if (change) { // add a note at the end, keep the rest
    const cur = JSON.parse(before.split('CURRENT WORKFLOW:\n')[1]);
    return JSON.stringify({ name: 'Updated workflow', trigger: cur.trigger || { typeId: 'trigger_lead_created', config: {} }, steps: [...cur.steps, { id: 'added', typeId: 'action_add_note', label: 'Add a note', config: { content: change.slice(0, 200) }, after: cur.steps.at(-1)?.id || '', branch: '' }] });
  }
  const text = said.toLowerCase();
  if (/whatsapp|chat|message/.test(text)) {
    return JSON.stringify({ name: 'Answer pricing chats', trigger: { typeId: 'trigger_message_received', config: { channel: 'any', keywords: 'price, quote' } }, steps: [
      { id: 's1', typeId: 'condition_if_else', label: 'Do we have their email?', config: { match: 'all', rules: [{ field: 'contact.email', operator: 'is_not_empty', value: '' }] } },
      { id: 's2', typeId: 'action_ai_chat', label: 'Let Nexa answer', config: { goal: 'Answer pricing questions and book a call' }, after: 's1', branch: 'yes' },
      { id: 's3', typeId: 'action_reply_chat', label: 'Ask for their email', config: { body: 'Happy to help! What email should we send the quote to?' }, after: 's1', branch: 'no' } ] });
  }
  return JSON.stringify(/won/.test(text)
    ? { name: 'Deal won hand-off', trigger: { typeId: 'trigger_deal_won', config: {} }, steps: [
        { typeId: 'action_create_project', label: 'Create project in Work', config: { name: '{{deal.name}}' } },
        { typeId: 'action_send_email', label: 'Notify owner', config: { to: 'owner', subject: 'Deal won: {{deal.name}}', body: 'A delivery project was created for {{deal.name}}.' } } ] }
    : { name: 'New lead follow-up', trigger: { typeId: 'trigger_lead_created', config: { source: 'any' } }, steps: [
        { typeId: 'action_create_task', label: 'Follow up', config: { title: 'Call {{lead.companyName}}', dueInDays: 1, priority: 'high' } } ] });
}
module.exports = { mockWorkflowDraft };
