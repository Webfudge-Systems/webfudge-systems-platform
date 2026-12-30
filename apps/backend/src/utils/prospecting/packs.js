'use strict';

/**
 * Lead credit packs (Find leads), paid through Razorpay. A purchase is a billing-payment row (kind lead_credits),
 * so the invoice, GST, /billing/verify and webhook code of plan billing is reused.
 *
 * Bought credits do not expire. They are used after the monthly credits (see credits.js).
 */

const razorpay = require('../razorpay');
const { GST_RATE, round2, invoiceNumber } = require('../billing');
const { getOrgAccess } = require('../saas-access');
const credits = require('./credits');
const { isEnabled, ProspectingError } = require('./config');

const PAY_UID = 'api::billing-payment.billing-payment';
const APP_UID = 'api::app.app';
const ORG_UID = 'api::organization.organization';
const relId = (v) => (v && typeof v === 'object' ? v.id : v);

/** Prices in rupees, before GST. The browser only sends the id. */
const PACKS = [
  { id: 'leads_50', credits: 50, price: 499 },
  { id: 'leads_200', credits: 200, price: 1499 },
];

const priced = (pack) => {
  const tax = round2(pack.price * GST_RATE);
  return { ...pack, tax, total: round2(pack.price + tax) };
};

/** Micro USD kept free under the platform spending limit per credit sold, misses included (a found contact costs about 8000). */
const COST_PER_CREDIT = 20000;

/** Packs this organization can buy now. Empty on Free and trial plans, and when we could not deliver the credits. */
async function availablePacks(orgId) {
  if (!isEnabled() || !razorpay.isConfigured()) return [];
  const crm = (await getOrgAccess(strapi, orgId)).crm;
  if (crm?.state !== 'active' || !crm.leadCreditsMonthly) return [];
  const free = (await credits.unspentMicro()) - (await credits.outstandingBought()) * COST_PER_CREDIT;
  return PACKS.filter((p) => p.credits * COST_PER_CREDIT <= free).map(priced);
}

async function createOrder(orgId, { user, packId }) {
  const pack = (await availablePacks(orgId)).find((p) => p.id === packId);
  if (!pack) throw new ProspectingError('Lead credits cannot be bought right now. Please contact us.', 'PACK_UNAVAILABLE', 409);
  const [app] = await strapi.entityService.findMany(APP_UID, { filters: { slug: 'crm' }, limit: 1 });
  const org = await strapi.entityService.findOne(ORG_UID, orgId, { fields: ['name', 'billingDetails'] });
  const description = `${pack.credits} lead credits`;
  const meta = { description, credits: pack.credits, packId: pack.id };
  const payment = await strapi.entityService.create(PAY_UID, {
    data: {
      organization: orgId, app: app?.id, kind: 'lead_credits', users: 0, currency: 'INR', status: 'created',
      amountSubtotal: pack.price, taxAmount: pack.tax, amountTotal: pack.total, createdByUser: user.id, billingDetails: org?.billingDetails || null, meta,
    },
  });
  const amount = Math.round(pack.total * 100);
  let order;
  try {
    order = await razorpay.createOrder({ amount, receipt: `wf_${payment.id}`, notes: { paymentId: String(payment.id), organizationId: String(orgId), kind: 'lead_credits' } });
  } catch (error) {
    await strapi.entityService.update(PAY_UID, payment.id, { data: { status: 'failed', meta: { ...meta, error: error.message } } });
    strapi.log.error(`[prospecting] Razorpay order failed: ${error.message}`);
    throw new ProspectingError('We could not start the payment. Please try again in a minute.', 'ORDER_FAILED', 502);
  }
  await strapi.entityService.update(PAY_UID, payment.id, { data: { razorpayOrderId: order.id } });
  return {
    keyId: razorpay.keyId(), orderId: order.id, amount, currency: 'INR', name: 'Webfudge Systems', description: `Fudge Grow · ${description}`,
    prefill: { name: [user.firstName, user.lastName].filter(Boolean).join(' '), email: user.email, contact: user.phone || '' },
    notes: { organization: org?.name || '' }, paymentId: payment.id,
  };
}

/**
 * Marks the purchase paid and adds the credits, in one transaction: only the call that moves the row to "paid"
 * adds them, so the browser callback and any number of webhooks count once.
 */
async function applyPayment(payment, razorpayPaymentId) {
  if (payment.status === 'paid') return { payment, added: false };
  const orgId = relId(payment.organization);
  const amount = Number(payment.meta?.credits);
  if (!orgId || !Number.isSafeInteger(amount) || amount < 1) throw new Error(`Lead credit payment ${payment.id} has no organization or credits`);
  const key = await credits.ensureBought(orgId);
  const paidAt = new Date();
  const updated = await strapi.entityService.update(PAY_UID, payment.id, {
    data: { paidAt, razorpayPaymentId: razorpayPaymentId || payment.razorpayPaymentId, invoiceNumber: invoiceNumber({ id: payment.id, paidAt }) },
  });
  const added = await strapi.db.transaction(async ({ trx }) => {
    const table = strapi.db.metadata.get(PAY_UID).tableName;
    const moved = await trx(table).where('id', payment.id).whereNot('status', 'paid').update({ status: 'paid' });
    if (!moved) return false;
    if (!(await credits.bump(key, { bought: amount }, {}, trx))) throw new Error(`Lead credit balance ${key} is missing`);
    return true;
  });
  return { payment: { ...updated, status: 'paid' }, added };
}

module.exports = { PACKS, availablePacks, createOrder, applyPayment };
