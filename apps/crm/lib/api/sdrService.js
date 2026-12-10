import strapiClient from '../strapiClient';

/** G12: AI SDR on WhatsApp (SaaS only). */
const sdrService = {
  getSettings: () => strapiClient.get('/crm-sdr/settings'),
  saveSettings: (data) => strapiClient.put('/crm-sdr/settings', data),
  overview: () => strapiClient.get('/crm-sdr/overview'),
  forLead: (leadId) => strapiClient.get(`/crm-sdr/leads/${leadId}`),
  start: (leadId) => strapiClient.post(`/crm-sdr/leads/${leadId}/start`, {}),
  approve: (runId) => strapiClient.post(`/crm-sdr/runs/${runId}/approve`, {}),
  reject: (runId) => strapiClient.post(`/crm-sdr/runs/${runId}/reject`, {}),
  stop: (runId) => strapiClient.post(`/crm-sdr/runs/${runId}/stop`, {}),
};

export const STATUS_LABELS = {
  scheduled: 'Scheduled',
  waiting_approval: 'Waiting for approval',
  awaiting_reply: 'Waiting for the lead',
  qualifying: 'Asking questions',
  booking: 'Offering meeting times',
  handed_off: 'Handed to a person',
  booked: 'Meeting booked',
  stopped: 'Stopped',
  skipped: 'Skipped',
  failed: 'Failed',
};

export const REASON_LABELS = {
  requested_human: 'The lead asked for a person',
  keyword: 'A handoff keyword was used',
  unsure: 'The AI was not sure it understood',
  question_needs_human: 'A question the knowledge base cannot answer',
  max_turns: 'Turn limit reached',
  credits_exhausted: 'AI credits used up',
  ai_error: 'The AI model was not reachable',
  no_slots: 'No free meeting time',
  low_score: 'Score below the booking threshold',
  declined_booking: 'The lead did not pick a time',
  non_text: 'The lead sent a non-text message',
  no_template: 'Window closed and no opener template set',
  window_closed: 'WhatsApp 24h window closed',
  human_takeover: 'A person took over',
  opted_out: 'The lead opted out',
  consent_blocked: 'Messaging blocked by consent',
  declined: 'The lead is not interested',
  no_reply: 'No reply for 72 hours',
  manual_stop: 'Stopped by a person',
  booked: 'Meeting booked',
};

export default sdrService;
