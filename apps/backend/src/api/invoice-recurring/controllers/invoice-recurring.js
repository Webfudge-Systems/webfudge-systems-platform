'use strict';

const { createInvoiceCrud } = require('../../../utils/invoice-crud');
const { requireInvoiceArea } = require('../../../utils/invoice-access');
const { generateInvoiceFromTemplate } = require('../../../utils/invoice-service');
const { addInterval } = require('../../../utils/invoice-math');

const UID = 'api::invoice-recurring.invoice-recurring';
const base = createInvoiceCrud(UID, { area: 'invoices', filterable: ['status'], search: ['name'] });

module.exports = (args) => {
  const ctrl = base(args);
  const { strapi } = args;
  return {
    ...ctrl,
    /** Generates an invoice for every ACTIVE schedule of this organization that is due today or earlier. */
    async runDue(ctx) {
      if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials');
      if (!ctx.state.orgId) return ctx.forbidden('No active organization');
      const denied = requireInvoiceArea(ctx, 'invoices', 'write');
      if (denied) return denied;
      const today = new Date().toISOString().slice(0, 10);
      const due = await strapi.entityService.findMany(UID, { filters: { organization: ctx.state.orgId, status: 'ACTIVE', nextRunOn: { $lte: today } }, limit: 200 });
      const created = [];
      for (const rec of due) {
        if (rec.endsOn && rec.endsOn < rec.nextRunOn) { await strapi.entityService.update(UID, rec.id, { data: { status: 'ENDED' } }); continue; }
        const invoice = await generateInvoiceFromTemplate(strapi, ctx.state.orgId, rec.template || {}, { autoSend: rec.autoSend, issueDate: rec.nextRunOn });
        created.push(invoice.id);
        const next = addInterval(rec.nextRunOn, rec.frequency);
        await strapi.entityService.update(UID, rec.id, { data: { lastRunOn: rec.nextRunOn, nextRunOn: next, runCount: (rec.runCount || 0) + 1, status: rec.endsOn && next > rec.endsOn ? 'ENDED' : 'ACTIVE' } });
      }
      return { data: { generated: created.length, invoiceIds: created } };
    },
  };
};
