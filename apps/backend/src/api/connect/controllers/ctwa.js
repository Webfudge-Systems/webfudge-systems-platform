'use strict';

/** Connect C17 (SaaS only): GET /connect-ctwa/report. Manager+ (same gate as analytics); org comes from the verified session. */
const { isSaas } = require('../../../utils/platform');
const { connectCan } = require('../../../utils/connect-roles');
const X = require('../../../utils/connect-inbox-ext');
const { validDate } = require('../../../utils/ad-attribution');

const day = (d) => d.toISOString().slice(0, 10);

module.exports = {
  async report(ctx) {
    if (!isSaas()) return ctx.notFound('Not available');
    if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
    const orgId = ctx.state.orgId;
    if (!orgId) return ctx.forbidden('No active organization');
    if (!connectCan(await X.resolveRole(ctx), 'analytics')) return ctx.forbidden('CTWA report requires manager access');
    const to = validDate(ctx.query?.to) || day(new Date());
    const from = validDate(ctx.query?.from) || day(new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 86400000));
    if (from > to) return ctx.badRequest('"from" must not be after "to".');
    if (Date.parse(to) - Date.parse(from) > 366 * 86400000) return ctx.badRequest('Pick a range of a year or less.');
    ctx.body = { data: { from, to, ...(await require('../../../utils/connect-ctwa').report({ orgId, from, to })) } };
  },
};
