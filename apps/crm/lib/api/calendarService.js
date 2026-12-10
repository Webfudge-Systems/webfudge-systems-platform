/**
 * Calendar sync (ticket G9, SaaS only), Strapi /crm-calendar/*.
 * The server keeps every OAuth token; these calls only return statuses and meeting metadata.
 */
import strapiClient from '../strapiClient';

const BASE = '/crm-calendar';

const calendarService = {
  /** { providers: [{ provider, configured }], accounts: [...] } */
  async status() {
    return (await strapiClient.get(`${BASE}/status`))?.data || { providers: [], accounts: [] };
  },
  /** Provider login URL ("google" | "microsoft"); the browser goes there and comes back to Settings → Calendar. */
  async connectUrl(provider) {
    return (await strapiClient.post(`${BASE}/connect`, { provider }))?.data?.url || null;
  },
  async updateAccount(id, patch) {
    return (await strapiClient.put(`${BASE}/accounts/${id}`, patch))?.data || null;
  },
  async disconnect(id) {
    return strapiClient.delete(`${BASE}/accounts/${id}`);
  },
  async syncNow() {
    return (await strapiClient.post(`${BASE}/sync`, {}))?.data || null;
  },
  /** Meetings on a record, each with the calendar it is synced to: { leadCompanyId | contactId | dealId }. */
  async timeline(params) {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
    const res = await strapiClient.get(`${BASE}/timeline?${q}`);
    return Array.isArray(res?.data) ? res.data : [];
  },
};

export default calendarService;
