'use strict';

/** Pure invoice calculations shared by the controller, recurring runner and tests. */

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** lineItems: [{ quantity, rate, taxRate? }]. Invoice-level taxRate/discount apply when a line has no own taxRate. */
function computeTotals({ lineItems = [], taxRate = 0, discount = 0, amountPaid = 0 } = {}) {
  const lines = Array.isArray(lineItems) ? lineItems : [];
  let subtotal = 0;
  let tax = 0;
  for (const l of lines) {
    const amount = num(l.quantity) * num(l.rate);
    subtotal += amount;
    tax += amount * (num(l.taxRate ?? taxRate) / 100);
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

module.exports = { round2, computeTotals, deriveStatus, formatInvoiceNumber, addInterval };
