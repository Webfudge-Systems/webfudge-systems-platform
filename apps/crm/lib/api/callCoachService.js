/**
 * AI call coach + meeting summaries (ticket G18, SaaS only), Strapi /crm-call-coach/*.
 */
import strapiClient from '../strapiClient';

const BASE = '/crm-call-coach';

export const coachErrorMessage = (e, fallback = 'Something went wrong') => e?.response?.data?.error?.message || e?.message || fallback;

const callCoachService = {
  async status() {
    return (await strapiClient.get(`${BASE}/status`))?.data || null;
  },
  /** { status, transcript, segments, language, summary, coach, canAnalyze } */
  async getCall(callId) {
    return (await strapiClient.get(`${BASE}/calls/${callId}`))?.data || null;
  },
  async analyzeCall(callId, { language = 'auto', force = false } = {}) {
    return (await strapiClient.post(`${BASE}/calls/${callId}/analyze`, { language, force }))?.data || null;
  },
  async analyzeMeeting(meetingId, { transcript, language = 'auto' } = {}) {
    return (await strapiClient.post(`${BASE}/meetings/${meetingId}/analyze`, { transcript, language }))?.data || null;
  },
};

export default callCoachService;
