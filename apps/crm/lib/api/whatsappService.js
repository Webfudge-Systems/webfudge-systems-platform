/**
 * WhatsApp on a lead / contact / deal (ticket G8, SaaS only), Strapi /crm-whatsapp/*.
 * The chat itself lives in Fudge Connect; Grow only reads and answers it.
 */
import strapiClient from '../strapiClient';

const BASE = '/crm-whatsapp';

export const errorMessage = (e, fallback = 'Something went wrong') => e?.response?.data?.error?.message || e?.message || fallback;
export const errorCode = (e) => e?.response?.data?.error?.details?.code || null;

const qs = (target) => new URLSearchParams(Object.entries(target).filter(([, v]) => v != null && v !== '')).toString();

const whatsappService = {
  /** { state, record, conversation, messages, serviceWindow, consent, canSend, ... }. target: one of { leadCompanyId | contactId | dealId } */
  async thread(target) {
    return (await strapiClient.get(`${BASE}/thread?${qs(target)}`))?.data || null;
  },
  /** payload: { type: 'text'|'template', body, template: { id, name, language, params }, media: { kind, url, filename, caption } } */
  async send(target, payload) {
    return (await strapiClient.post(`${BASE}/send`, { ...target, ...payload }))?.data || null;
  },
};

export default whatsappService;
