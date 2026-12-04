'use strict';

/** Offline stand-in for the P6 workflow draft (no AI key needed locally / in tests). */
function mockWorkflowDraft(req) {
  const props = req.jsonSchema?.properties || {};
  if (!(props.trigger && props.steps)) return null;
  const text = JSON.stringify(req.messages || []).toLowerCase();
  const won = /won/.test(text);
  return JSON.stringify(won
    ? { name: 'Deal won hand-off', trigger: { typeId: 'trigger_deal_won', config: {} }, steps: [
        { typeId: 'action_create_project', label: 'Create project in Work', config: { name: '{{deal.name}}' } },
        { typeId: 'action_send_email', label: 'Notify owner', config: { to: 'owner', subject: 'Deal won: {{deal.name}}', body: 'A delivery project was created for {{deal.name}}.' } } ] }
    : { name: 'New lead follow-up', trigger: { typeId: 'trigger_lead_created', config: { source: 'any' } }, steps: [
        { typeId: 'action_create_task', label: 'Follow up', config: { title: 'Call {{lead.companyName}}', dueInDays: 1, priority: 'high' } } ] });
}
module.exports = { mockWorkflowDraft };
