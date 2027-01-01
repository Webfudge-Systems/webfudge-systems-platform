'use strict';

const { computeTotals, deriveStatus, formatInvoiceNumber, round2 } = require('./invoice-math');

const INVOICE = 'api::invoice.invoice';
const SETTING = 'api::invoice-setting.invoice-setting';
const PAYMENT = 'api::invoice-payment.invoice-payment';

async function getSettings(strapi, orgId) {
  const [row] = await strapi.entityService.findMany(SETTING, { filters: { organization: orgId }, limit: 1 });
  return row || null;
}

/** Reserves and returns the next invoice number for the org (bumps the counter in settings). */
async function reserveInvoiceNumber(strapi, orgId) {
  let s = await getSettings(strapi, orgId);
  if (!s) s = await strapi.entityService.create(SETTING, { data: { organization: orgId } });
  let n = s.nextNumber || 1;
  // Skip numbers already typed by hand, so two invoices never share one.
  for (let i = 0; i < 500; i++, n++) {
    const taken = await strapi.db.query(INVOICE).count({ where: { organization: orgId, invoiceNumber: formatInvoiceNumber(s.numberPrefix, n) } });
    if (!taken) break;
  }
  await strapi.entityService.update(SETTING, s.id, { data: { nextNumber: n + 1 } });
  return formatInvoiceNumber(s.numberPrefix, n);
}

/** Applies totals and a consistent status to an invoice payload. */
function applyTotals(data) {
  const t = computeTotals(data);
  const out = { ...data, subtotal: t.subtotal, total: t.total, amountPaid: t.amountPaid, balanceDue: t.balanceDue };
  out.status = deriveStatus({ status: data.status || 'DRAFT', total: t.total, amountPaid: t.amountPaid, dueDate: data.dueDate });
  return out;
}

/** Older invoices can have a paid amount typed in without any payment rows. Writes it down as one, so adding a payment does not lose it. */
async function keepEarlierPaid(strapi, invoice, orgId) {
  const earlier = Number(invoice.amountPaid) || 0;
  if (!(earlier > 0)) return;
  const [known] = await strapi.entityService.findMany(PAYMENT, { filters: { invoice: invoice.id }, limit: 1 });
  if (known) return;
  await strapi.entityService.create(PAYMENT, { data: { amount: earlier, paidOn: invoice.invoiceDate || null, method: 'OTHER', reference: 'Paid earlier', invoice: invoice.id, organization: orgId } });
}

/** Recomputes amountPaid from the payment ledger and refreshes balance + status. */
async function refreshInvoiceFromPayments(strapi, invoiceId) {
  const payments = await strapi.entityService.findMany(PAYMENT, { filters: { invoice: invoiceId }, limit: 1000 });
  const paid = round2(payments.reduce((s, p) => s + Number(p.amount || 0), 0));
  const inv = await strapi.entityService.findOne(INVOICE, invoiceId);
  const t = computeTotals({ lineItems: inv.lineItems, taxRate: inv.taxRate, discount: inv.discount, amountPaid: paid });
  const status = inv.status === 'DRAFT' && paid === 0 ? 'DRAFT' : deriveStatus({ status: inv.status === 'DRAFT' ? 'SENT' : inv.status, total: t.total, amountPaid: paid, dueDate: inv.dueDate });
  return strapi.entityService.update(INVOICE, invoiceId, { data: { amountPaid: paid, balanceDue: t.balanceDue, status, paidOn: status === 'PAID' ? payments.map((p) => String(p.paidOn || '')).sort().pop() || null : null } });
}

/** Creates an invoice for an org from a recurring template (a partial invoice payload). */
async function generateInvoiceFromTemplate(strapi, orgId, template, { autoSend = false, issueDate } = {}) {
  const settings = await getSettings(strapi, orgId);
  const issue = issueDate || new Date().toISOString().slice(0, 10);
  const due = new Date(`${issue}T00:00:00Z`);
  due.setUTCDate(due.getUTCDate() + (settings?.defaultDueDays ?? 15));
  const data = applyTotals({
    ...template,
    organization: orgId,
    invoiceNumber: await reserveInvoiceNumber(strapi, orgId),
    invoiceDate: issue,
    dueDate: due.toISOString().slice(0, 10),
    status: autoSend ? 'SENT' : 'DRAFT',
    amountPaid: 0,
  });
  delete data.id; delete data.documentId;
  const created = await strapi.entityService.create(INVOICE, { data });
  if (autoSend && created.billToEmail) await sendInvoiceEmail(strapi, created).catch((e) => strapi.log.warn(`invoice email failed: ${e.message}`));
  return created;
}

/** Emails an invoice through Resend. Mock (logged only) when RESEND_API_KEY is not set. */
async function sendInvoiceEmail(strapi, invoice, { to, message, attachment } = {}) {
  const recipient = to || invoice.billToEmail;
  if (!recipient) throw new Error('No customer email on this invoice');
  const pdf = attachment?.content && /^[A-Za-z0-9+/=]+$/.test(attachment.content) ? { filename: String(attachment.filename || 'invoice.pdf').replace(/[^\w.\- ]/g, '').slice(0, 120), content: attachment.content } : null;
  const link = `${process.env.INVOICE_APP_URL || process.env.NEXT_PUBLIC_INVOICE_APP_URL || ''}/invoices/${invoice.id}`;
  const subject = `Invoice ${invoice.invoiceNumber} from ${invoice.fromOrgName || 'us'}`;
  const text = `${message || `Please find your invoice ${pdf ? 'attached' : 'below'}.`}\n\nInvoice ${invoice.invoiceNumber}\nTotal: ${invoice.currency || 'INR'} ${invoice.total}\nBalance due: ${invoice.currency || 'INR'} ${invoice.balanceDue}\nDue: ${invoice.dueDate || 'on receipt'}\n${link && !pdf ? `\nView: ${link}\n` : ''}`;
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    strapi.log.info(`[invoice] (mock email) to=${recipient} subject="${subject}"`);
    return { mock: true, to: recipient, subject };
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.INVOICE_FROM_EMAIL || process.env.RESEND_FROM_EMAIL || 'invoices@webfudge.in', to: [recipient], subject, text, ...(pdf ? { attachments: [pdf] } : {}) }),
  });
  if (!res.ok) throw new Error(`Email provider returned ${res.status}`);
  return { mock: false, to: recipient, subject };
}

module.exports = { keepEarlierPaid, getSettings, reserveInvoiceNumber, applyTotals, refreshInvoiceFromPayments, generateInvoiceFromTemplate, sendInvoiceEmail };
