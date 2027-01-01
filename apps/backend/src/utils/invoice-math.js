'use strict';

/** Pure invoice calculations shared by the controller, recurring runner and tests. */

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Grow saves lines as { name, qty, gstRate }, Invoice as { description, quantity, taxRate }. Both are read the same way. */
const lineQty = (l) => num(l?.quantity ?? l?.qty);
const blank = (v) => v === undefined || v === null || v === '';
const lineTaxRate = (l, fallback = 0) => num(!blank(l?.taxRate) ? l.taxRate : !blank(l?.gstRate) ? l.gstRate : fallback);

/** lineItems: [{ quantity | qty, rate, taxRate? | gstRate? }]. Invoice-level taxRate applies when a line has no rate of its own. */
function computeTotals({ lineItems = [], taxRate = 0, discount = 0, amountPaid = 0 } = {}) {
  const lines = Array.isArray(lineItems) ? lineItems : [];
  let subtotal = 0;
  let tax = 0;
  for (const l of lines) {
    const amount = lineQty(l) * num(l?.rate);
    subtotal += amount;
    tax += amount * (lineTaxRate(l, taxRate) / 100);
  }
  const disc = Math.min(num(discount), subtotal);
  // Discount reduces the taxable base proportionally.
  const taxAfterDiscount = subtotal > 0 ? tax * ((subtotal - disc) / subtotal) : 0;
  const total = round2(subtotal - disc + taxAfterDiscount);
  const paid = round2(amountPaid);
  return { subtotal: round2(subtotal), tax: round2(taxAfterDiscount), total, amountPaid: paid, balanceDue: round2(Math.max(total - paid, 0)) };
}

/** Status after totals / dates change. Never overrides DRAFT or CANCELLED. */
function deriveStatus({ status, total, amountPaid, dueDate }, today = new Date()) {
  if (status === 'DRAFT' || status === 'CANCELLED') return status;
  const t = num(total);
  const paid = num(amountPaid);
  if (t > 0 && paid >= t) return 'PAID';
  if (paid > 0) return 'PARTIAL';
  if (dueDate && new Date(dueDate) < new Date(today.toISOString().slice(0, 10))) return 'OVERDUE';
  return 'SENT';
}

/** "INV-0007" style: prefix + zero padded counter. */
function formatInvoiceNumber(prefix, counter, pad = 4) {
  return `${prefix || 'INV-'}${String(counter).padStart(pad, '0')}`;
}

function addInterval(dateStr, frequency) {
  const d = new Date(`${String(dateStr).slice(0, 10)}T00:00:00Z`);
  if (frequency === 'WEEKLY') d.setUTCDate(d.getUTCDate() + 7);
  else if (frequency === 'QUARTERLY') d.setUTCMonth(d.getUTCMonth() + 3);
  else if (frequency === 'YEARLY') d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * An invoice as it should be read today: totals worked out from its lines (older Grow invoices were stored with a
 * zero total) and a status that follows the due date. Nothing is written.
 */
function readInvoice(inv, today = new Date()) {
  if (!inv || !Array.isArray(inv.lineItems) || !inv.lineItems.length) return inv;
  const t = computeTotals(inv);
  const wasPaid = inv.status === 'PAID' && num(inv.amountPaid) === 0; // marked as paid by hand before payments existed
  const amountPaid = wasPaid ? t.total : t.amountPaid;
  return {
    ...inv,
    subtotal: t.subtotal,
    total: t.total,
    amountPaid,
    balanceDue: round2(Math.max(t.total - amountPaid, 0)),
    status: deriveStatus({ status: inv.status || 'DRAFT', total: t.total, amountPaid, dueDate: inv.dueDate }, today),
  };
}

module.exports = { lineQty, lineTaxRate, readInvoice, round2, computeTotals, deriveStatus, formatInvoiceNumber, addInterval };
