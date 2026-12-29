import strapiClient from '../strapiClient';

/** Find leads. SaaS only; the backend enforces RBAC, plan, credits and org scope. */
const unwrap = (res) => res?.data ?? res;

const prospectingService = {
  async status() {
    return unwrap(await strapiClient.get('/crm-prospecting/status'));
  },
  async list(page = 1) {
    return unwrap(await strapiClient.get('/crm-prospecting/prospects', { page }));
  },
  /** filters, or { searchId } for the next page of a search. */
  async search(input) {
    return unwrap(await strapiClient.post('/crm-prospecting/search', input));
  },
  async findContact(id) {
    return unwrap(await strapiClient.post(`/crm-prospecting/prospects/${id}/contact`, {}));
  },
  async add(ids) {
    return unwrap(await strapiClient.post('/crm-prospecting/prospects/add', { ids }));
  },
  async dismiss(id) {
    return unwrap(await strapiClient.post(`/crm-prospecting/prospects/${id}/dismiss`, {}));
  },
  async removePerson(id, reason) {
    return unwrap(await strapiClient.post(`/crm-prospecting/prospects/${id}/remove-person`, { reason }));
  },
};

export default prospectingService;
