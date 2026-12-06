'use strict';

/**
 * Wallet top-ups by Razorpay (C18). A top-up is a billing-payment row (kind wallet_topup) so the existing
 * invoice, GST and webhook code is reused. The amount the customer picks is credited to the wallet; GST
 * (same rate and rounding as plan billing) is added on top and printed on the invoice.
 *
 * Credited exactly once: the ledger ref is topup:<billing-payment id>, so the browser callback and the
 * webhook can both arrive (in any order, or together) and the second one changes nothing.
 */

const razorpay = require('./razorpay');
const { GST_RATE, round2, invoiceNumber } = require('./billing');
const { topupLimits } = require('./connect-pricing');
const wallet = require('./connect-wallet');

const PAY_UID = 'api::billing-payment.billing-payment';
const APP_UID = 'api::app.app';
const SUB_UID = 'api::subscription.subscription';
const ORG_UID = 'api::organization.organization';
const relId = (v) => (v && typeof v === 'object' ? v.id : v);

async function createTopup({ orgId, user, amountPaise }) {
  const { minPaise, maxPaise } = topupLimits();
  if (!Number.isSafeInteger(amountPaise) || amountPaise < minPaise || amountPaise > maxPaise) {
    throw new wallet.WalletError(`Choose a top-up between ₹${minPaise / 100} and ₹${maxPaise / 100}.`, 'TOPUP_RANGE');
  }
  if (!razorpay.isConfigured()) {
    throw new wallet.WalletError('Online payments are not switched on yet. Contact us to add wallet balance.', 'PAYMENTS_DISABLED');
  }
  const [app] = await strapi.entityService.findMany(APP_UID, { filters: { slug: 'connect' }, limit: 1 });
  const [sub] = app ? await strapi.entityService.findMany(SUB_UID, { filters: { organization: orgId, app: app.id }, limit: 1 }) : [];
  const org = await strapi.entityService.findOne(ORG_UID, orgId, { fields: ['name', 'billingDetails'] });

  const subtotal = amountPaise / 100;
  const tax = round2(subtotal * GST_RATE);
  const total = round2(subtotal + tax);
  const description = `WhatsApp wallet top-up · ₹${subtotal.toLocaleString('en-IN')} credit`;
  const payment = await strapi.entityService.create(PAY_UID, {
    data: {
      organization: orgId, subscription: sub?.id, app: app?.id, kind: 'wallet_topup', users: 0, currency: 'INR', status: 'created',
      amountSubtotal: subtotal, taxAmount: tax, amountTotal: total, createdByUser: user.id, billingDetails: org?.billingDetails || null,
      meta: { description, creditPaise: amountPaise, unitPrice: null },
    },
  });
  let order;
  try {
    order = await razorpay.createOrder({
      amount: Math.round(total * 100), receipt: `wf_${payment.id}`,
      notes: { paymentId: String(payment.id), organizationId: String(orgId), kind: 'wallet_topup' },
    });
  } catch (error) {
    await strapi.entityService.update(PAY_UID, payment.id, { data: { status: 'failed', meta: { ...payment.meta, error: error.message } } });
    throw new wallet.WalletError('We could not start the payment. Please try again in a minute.', 'ORDER_FAILED', 502);
  }
  await strapi.entityService.update(PAY_UID, payment.id, { data: { razorpayOrderId: order.id } });
  return {
    keyId: razorpay.keyId(), orderId: order.id, amount: Math.round(total * 100), currency: 'INR', name: 'Webfudge Systems',
    description: `Fudge Connect · ${description}`,
    prefill: { name: [user.firstName, user.lastName].filter(Boolean).join(' '), email: user.email, contact: user.phone || '' },
    notes: { organization: org?.name || '' }, paymentId: payment.id,
    quote: { creditPaise: amountPaise, subtotal, taxRate: GST_RATE, tax, total },
  };
}

/** Marks the top-up paid and credits the wallet. Safe to call any number of times. */
async function applyTopupPayment(paymentOrId, razorpayPaymentId) {
  const id = typeof paymentOrId === 'object' ? paymentOrId.id : paymentOrId;
  const payment = await strapi.entityService.findOne(PAY_UID, id, { populate: { organization: true } });
  if (!payment || payment.kind !== 'wallet_topup') return null;
  let current = payment;
  if (payment.status !== 'paid') {
    const paidAt = new Date();
    current = await strapi.entityService.update(PAY_UID, payment.id, {
      data: { status: 'paid', paidAt, razorpayPaymentId: razorpayPaymentId || payment.razorpayPaymentId, invoiceNumber: invoiceNumber({ id: payment.id, paidAt }) },
    });
  }
  const creditPaise = Number(payment.meta?.creditPaise) || Math.round(Number(payment.amountSubtotal) * 100);
  // Runs even when the payment was already marked paid: heals a crash between the two steps.
  const res = await wallet.credit(relId(payment.organization), creditPaise, {
    ref: `topup:${payment.id}`, type: 'topup', reason: 'Wallet top-up',
    metadata: { paymentId: payment.id, invoiceNumber: current.invoiceNumber, razorpayPaymentId: razorpayPaymentId || payment.razorpayPaymentId || null, gstPaise: Math.round(Number(payment.taxAmount) * 100) },
  });
  return { payment: current, credit: res };
}

module.exports = { createTopup, applyTopupPayment };
