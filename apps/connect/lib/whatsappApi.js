import { request } from './api'
// WhatsApp number onboarding API (C4). Admin/Owner manage, any Connect member can read status.
const call = async (method, path, body) => (await request(method, `/connect-whatsapp${path}`, body)).data

export const waStatus = () => call('GET', '/status')
export const waValidate = (provider, credentials) => call('POST', '/validate', { provider, credentials })
export const waConnect = (provider, name, credentials) => call('POST', '/channels', { provider, name, credentials })
export const waCheck = (id) => call('POST', `/channels/${id}/check`)
export const waDisconnect = (id) => call('POST', `/channels/${id}/disconnect`)
export const waReconnect = (id, credentials) => call('POST', `/channels/${id}/reconnect`, { credentials })
export const waRotateSecret = (id) => call('POST', `/channels/${id}/rotate-secret`)
export const waWebhook = (id) => call('GET', `/channels/${id}/webhook`)
export { STATE_LABEL, STATE_CLASS, missingFields } from './whatsappState'
