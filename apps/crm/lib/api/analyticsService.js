/**
 * Grow analytics (ticket G15) — Strapi /crm-analytics.
 */
import strapiClient from '../strapiClient';

const analyticsService = {
  /** @param {{ from: string, to: string, max?: boolean, ownerId?: string|number, departmentId?: string|number }} params (YYYY-MM-DD; `max` covers everything there is) */
  async report(params) {
    const q = params.max ? { range: 'max' } : { from: params.from, to: params.to };
    if (params.ownerId) q.ownerId = params.ownerId;
    else if (params.departmentId) q.departmentId = params.departmentId;
    const res = await strapiClient.get('/crm-analytics', q);
    return { data: res?.data || null, meta: res?.meta || {} };
  },
};

export default analyticsService;
