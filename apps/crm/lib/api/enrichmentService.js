import strapiClient from '../strapiClient';

/** G25 data enrichment + duplicate scan. SaaS only; the backend enforces RBAC, plan and org scope. */
const unwrap = (res) => res?.data ?? res;

const enrichmentService = {
  async lookupGstin(gstin) {
    return unwrap(await strapiClient.post('/crm-enrichment/gstin/lookup', { gstin }));
  },
  async get(leadId) {
    return unwrap(await strapiClient.get(`/crm-enrichment/lead/${leadId}`));
  },
  async run(leadId, input = {}) {
    return unwrap(await strapiClient.post(`/crm-enrichment/lead/${leadId}/run`, input));
  },
  async apply(leadId, fields) {
    return unwrap(await strapiClient.post(`/crm-enrichment/lead/${leadId}/apply`, { fields }));
  },
  async dismiss(leadId, field) {
    return unwrap(await strapiClient.post(`/crm-enrichment/lead/${leadId}/dismiss`, { field }));
  },
  async undo(actionId) {
    return unwrap(await strapiClient.post(`/ai/actions/${actionId}/undo`, {}));
  },
  async duplicates() {
    return unwrap(await strapiClient.get('/crm-enrichment/duplicates'));
  },
  async scanDuplicates() {
    return unwrap(await strapiClient.post('/crm-enrichment/duplicates/run', {}));
  },
  async dismissDuplicate(groupId) {
    return unwrap(await strapiClient.post(`/crm-enrichment/duplicates/${groupId}/dismiss`, {}));
  },
};

export default enrichmentService;
