/**
 * Built-in calling (ticket G17, SaaS only), Strapi /crm-calling/*.
 * Provider credentials never come back from the server, only masked hints.
 */
import strapiClient from '../strapiClient';

const BASE = '/crm-calling';

export const errorMessage = (e, fallback = 'Something went wrong') => e?.response?.data?.error?.message || e?.message || fallback;

const callingService = {
  /** { enabled, canManage, myPhone, providers, outcomes, config (managers), agents } */
  async settings() {
    return (await strapiClient.get(`${BASE}/settings`))?.data || null;
  },
  async saveSettings(payload) {
    return (await strapiClient.put(`${BASE}/settings`, payload))?.data || null;
  },
  async saveAgent({ userId, phone }) {
    return (await strapiClient.put(`${BASE}/agents`, { userId, phone }))?.data || null;
  },
  /** Rings the agent first, then the customer. Pass one of leadCompanyId / contactId / dealId. */
  async call(target) {
    return (await strapiClient.post(`${BASE}/call`, target))?.data || null;
  },
  async calls(params = {}) {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
    const res = await strapiClient.get(`${BASE}/calls${q ? `?${q}` : ''}`);
    return { calls: Array.isArray(res?.data) ? res.data : [], total: res?.meta?.total ?? 0 };
  },
  async saveOutcome(id, { outcome, notes }) {
    return (await strapiClient.put(`${BASE}/calls/${id}`, { outcome, notes }))?.data || null;
  },
  async stats(days = 30) {
    return (await strapiClient.get(`${BASE}/stats?days=${days}`))?.data || null;
  },
  async setDoNotCall({ leadCompanyId, contactId, value }) {
    return (await strapiClient.post(`${BASE}/dnc`, { leadCompanyId, contactId, value }))?.data || null;
  },
};

export default callingService;
