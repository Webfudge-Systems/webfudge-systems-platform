'use strict';

/**
 * Items made in Fudge Invoice used to live in their own table. There is one product list now (crm-product), used by
 * Grow and Invoice alike, so this moves the old rows over once. Safe to run on every start: a moved item is archived.
 */

const { GST_RATES } = require('./gst');

const { readInvoice } = require('./invoice-math');

const INVOICE = 'api::invoice.invoice';
const ITEM = 'api::invoice-item.invoice-item';
const PRODUCT = 'api::crm-product.crm-product';
const key = (name, sku) => `${String(name || '').trim().toLowerCase()}|${String(sku || '').trim().toLowerCase()}`;
const nearestRate = (r) => GST_RATES.reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) ? b : a));

async function mergeInvoiceItems(strapi) {
  let moved = 0;
  for (;;) {
    const rows = await strapi.entityService.findMany(ITEM, { filters: { status: 'ACTIVE', organization: { id: { $notNull: true } } }, populate: { organization: { fields: ['id'] } }, limit: 200 });
    if (!rows.length) return moved;
    for (const it of rows) {
      const org = it.organization.id;
      const same = await strapi.entityService.findMany(PRODUCT, { filters: { organization: org, name: it.name }, limit: 20 });
      if (!same.some((p) => key(p.name, p.sku) === key(it.name, it.sku))) {
        await strapi.entityService.create(PRODUCT, {
          data: {
            name: it.name, sku: it.sku || null, description: it.description || null, kind: it.type === 'PRODUCT' ? 'product' : 'service', hsnSac: it.hsnSac || null,
            unit: it.unit || 'Nos', unitPrice: Number(it.rate) || 0, gstRate: nearestRate(Number(it.taxRate) || 0), active: true, organization: org,
          },
        });
        moved += 1;
      }
      await strapi.entityService.update(ITEM, it.id, { data: { status: 'ARCHIVED' } });
    }
  }
}

/** Invoices made in Grow were stored with a zero total (their quantities were not read). Works the numbers out again. */
async function repairZeroTotals(strapi) {
  const rows = await strapi.entityService.findMany(INVOICE, { filters: { total: 0 }, limit: 5000 });
  let fixed = 0;
  for (const row of rows) {
    const now = readInvoice(row);
    if (!(now.total > 0)) continue;
    await strapi.entityService.update(INVOICE, row.id, { data: { subtotal: now.subtotal, total: now.total, amountPaid: now.amountPaid, balanceDue: now.balanceDue } });
    fixed += 1;
  }
  return fixed;
}

module.exports = { mergeInvoiceItems, repairZeroTotals };
