'use strict';

/** Domain event catalog + canvas trigger-node mapping + trigger matching (pure). */

const EVENTS = {
  'lead.created': 'A lead is created',
  'deal.updated': 'A deal changes',
  'deal.stage_changed': 'A deal moves to another stage',
  'deal.won': 'A deal is won',
  'task.overdue': 'A task passes its due date',
  'message.received': 'A customer message arrives in Connect',
  'conversation.created': 'A new Connect conversation starts',
  'conversation.status_changed': 'A Connect conversation changes status',
  'lead.linked': 'A Connect chat is linked to a Grow lead',
  'conversation.sentiment_alert': 'A Connect customer sounds unhappy or urgent',
};

/** Canvas trigger node typeId → event. */
const TRIGGER_EVENT = {
  trigger_lead_created: 'lead.created',
  trigger_deal_updated: 'deal.updated',
  trigger_deal_stage_changed: 'deal.stage_changed',
  trigger_deal_won: 'deal.won',
  trigger_task_overdue: 'task.overdue',
  trigger_message_received: 'message.received',
  trigger_conversation_created: 'conversation.created',
  trigger_conversation_status_changed: 'conversation.status_changed',
  trigger_lead_linked: 'lead.linked',
  trigger_sentiment_alert: 'conversation.sentiment_alert',
};

const any = (v) => v == null || v === '' || v === 'any';
const words = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/[,\n]+/)).map((s) => String(s).trim()).filter(Boolean);
const eq = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();

/** Does the trigger node's config accept this event payload? */
function matchesTrigger(event, config = {}, payload = {}) {
  switch (event) {
    case 'lead.created':
      // Leads from Find leads never contacted the customer: only a workflow that names this source runs for them.
      if (any(config.source) && require('../prospecting/config').isProspectSource(payload.lead?.source)) return false;
      return (any(config.source) || eq(payload.lead?.source, config.source)) &&
        (any(config.segment) || String(payload.lead?.segment ?? '').toLowerCase().includes(String(config.segment).toLowerCase()));
    case 'deal.updated': {
      const changed = payload.changed || [];
      if (!any(config.field) && !changed.includes(config.field)) return false;
      if (!any(config.fromStage) && !eq(payload.previous?.stage, config.fromStage)) return false;
      return any(config.toStage) || eq(payload.deal?.stage, config.toStage);
    }
    case 'deal.stage_changed':
      return (any(config.fromStage) || eq(payload.previous?.stage, config.fromStage)) && (any(config.toStage) || eq(payload.deal?.stage, config.toStage));
    case 'task.overdue':
      return any(config.priority) || eq(payload.task?.priority, config.priority);
    case 'message.received':
      if (!any(config.channel) && !eq(payload.message?.channel, config.channel)) return false;
      if (!words(config.keywords).length) return true;
      return require('../connect-flows').keywordMatches({ keywords: words(config.keywords) }, payload.message?.text); // whole words, like the chatbot
    case 'conversation.created':
      return any(config.channel) || eq(payload.conversation?.channel, config.channel);
    case 'conversation.status_changed':
      return any(config.status) || eq(payload.conversation?.status, config.status);
    default:
      return Object.prototype.hasOwnProperty.call(EVENTS, event);
  }
}

module.exports = { EVENTS, TRIGGER_EVENT, matchesTrigger, words };
