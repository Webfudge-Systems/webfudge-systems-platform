'use strict';

const { round2 } = require('./invoice-math');

/** Builds the Invoice dashboard / report numbers from a list of invoices and payments. */
function summarize(invoices, payments, today = new Date()) {
  const todayStr = today.toISOString().slice(0, 10);
  const live = invoices.filter((i) => i.status !== 'CANCELLED' && i.status !== 'DRAFT' && i.documentType !== 'CREDIT_NOTE');
  const sum = (arr, f) => round2(arr.reduce((s, x) => s + Number(f(x) || 0), 0));
  const overdue = live.filter((i) => i.balanceDue > 0 && i.dueDate && i.dueDate < todayStr);
  const byMonth = {};
  for (const p of payments) {
    const m = String(p.paidOn || '').slice(0, 7);
    if (m) byMonth[m] = round2((byMonth[m] || 0) + Number(p.amount || 0));
  }
  const billedByMonth = {};
  for (const i of live) {
    const m = String(i.invoiceDate || '').slice(0, 7);
    if (m) billedByMonth[m] = round2((billedByMonth[m] || 0) + Number(i.total || 0));
  }
  const customers = {};
  for (const i of live) {
    const k = i.billToCompany || i.billToName || 'Unknown';
    customers[k] = round2((customers[k] || 0) + Number(i.total || 0));
  }
  // The last 12 months in a row, so a quiet month shows as zero instead of disappearing.
  const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11 + i, 1)).toISOString().slice(0, 7));
  return {
    totals: {
      billed: sum(live, (i) => i.total),
      collected: sum(payments, (p) => p.amount),
      outstanding: sum(live, (i) => i.balanceDue),
      overdue: sum(overdue, (i) => i.balanceDue),
      overdueCount: overdue.length,
      drafts: invoices.filter((i) => i.status === 'DRAFT').length,
      invoiceCount: invoices.length,
    },
    months: months.map((m) => ({ month: m, billed: billedByMonth[m] || 0, collected: byMonth[m] || 0 })),
    topCustomers: Object.entries(customers).map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total).slice(0, 5),
    byStatus: invoices.reduce((acc, i) => ({ ...acc, [i.status]: (acc[i.status] || 0) + 1 }), {}),
  };
}

module.exports = { summarize };
