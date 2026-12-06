import strapiClient from '../strapiClient';

/** G24: ad spend + cost-per-sale report (SaaS only). */
const adAttributionService = {
  report: (params = {}) => strapiClient.get('/crm-ad-attribution/report', params),
  listSpend: (params = {}) => strapiClient.get('/crm-ad-attribution/spend', params),
  addSpend: (data) => strapiClient.post('/crm-ad-attribution/spend', data),
  importCsv: (csv, platform) => strapiClient.post('/crm-ad-attribution/spend/import', { csv, platform }),
  removeSpend: (id) => strapiClient.delete(`/crm-ad-attribution/spend/${id}`),
  adapters: () => strapiClient.get('/crm-ad-attribution/adapters'),
  sync: (adapter, from, to) => strapiClient.post('/crm-ad-attribution/sync', { adapter, from, to }),
};

export default adAttributionService;
