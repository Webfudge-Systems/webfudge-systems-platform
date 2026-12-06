/**
 * Email sync, send, tracking and templates (ticket G9, SaaS only), Strapi /crm-email/*.
 * The server keeps every OAuth token; these calls only return addresses, statuses and message metadata.
 */
import strapiClient from '../strapiClient';

const BASE = '/crm-email';

const emailService = {
  /** { providers: [{ provider, configured }], accounts: [...], mergeFields: [...] } */
  async status() {
    return (await strapiClient.get(`${BASE}/status`))?.data || { providers: [], accounts: [], mergeFields: [] };
  },
  /** Provider login URL ("google" | "microsoft"); the browser goes there and comes back to Settings → Email. */
  async connectUrl(provider) {
    return (await strapiClient.post(`${BASE}/connect`, { provider }))?.data?.url || null;
  },
  async disconnect(accountId) {
    return strapiClient.delete(`${BASE}/accounts/${accountId}`);
  },
  async syncNow() {
    return (await strapiClient.post(`${BASE}/sync`, {}))?.data || null;
  },
  async send(payload) {
    return (await strapiClient.post(`${BASE}/send`, payload))?.data || null;
  },
  /** Renders merge fields for a lead/contact: { subject, body, unresolved[] }. */
  async preview(payload) {
    return (await strapiClient.post(`${BASE}/preview`, payload))?.data || null;
  },
  async messages({ leadCompanyId, contactId }) {
    const q = leadCompanyId ? `leadCompanyId=${leadCompanyId}` : `contactId=${contactId}`;
    const res = await strapiClient.get(`${BASE}/messages?${q}`);
    return Array.isArray(res?.data) ? res.data : [];
  },
  async templates() {
    const res = await strapiClient.get(`${BASE}/templates`);
    return Array.isArray(res?.data) ? res.data : [];
  },
  async createTemplate(t) {
    return (await strapiClient.post(`${BASE}/templates`, t))?.data || null;
  },
  async updateTemplate(id, t) {
    return (await strapiClient.put(`${BASE}/templates/${id}`, t))?.data || null;
  },
  async deleteTemplate(id) {
    return strapiClient.delete(`${BASE}/templates/${id}`);
  },
};

export default emailService;
