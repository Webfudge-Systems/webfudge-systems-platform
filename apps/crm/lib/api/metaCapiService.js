/**
 * Meta Conversions API lead-quality feedback (ticket G21, SaaS only) — Strapi /crm-meta/capi*.
 * The access token is write-only: the server never returns it.
 */
import strapiClient from '../strapiClient';

const BASE = '/crm-meta/capi';

const metaCapiService = {
  /** { enabled, pixelId, hasToken, testEventCode, currency, mapping, triggers: [{ key, label, value }], leadAdsConnected } */
  async getSettings() {
    return (await strapiClient.get(BASE))?.data || null;
  },
  async saveSettings(settings) {
    return (await strapiClient.put(BASE, { data: settings }))?.data || null;
  },
  async sendTest() {
    return (await strapiClient.post(`${BASE}/test`, {}))?.data || null;
  },
  async listEvents() {
    const res = await strapiClient.get(`${BASE}/events`);
    return Array.isArray(res?.data) ? res.data : [];
  },
  async retry(id) {
    return (await strapiClient.post(`${BASE}/events/${id}/retry`, {}))?.data || null;
  },
};

export default metaCapiService;
