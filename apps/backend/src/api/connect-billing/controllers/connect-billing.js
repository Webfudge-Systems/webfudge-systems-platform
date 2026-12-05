'use strict';

const { isSaas } = require('../../../utils/platform');
const { canManageOrganizationProfile } = require('../../../utils/rbac');
const razorpay = require('../../../utils/razorpay');
const { GST_RATE } = require('../../../utils/billing');
const { DEFAULT_RATES_PAISE, RATES_CONFIRMED, topupLimits } = require('../../../utils/connect-pricing');
const wallet = require('../../../utils/connect-wallet');
const topup = require('../../../utils/connect-wallet-topup');
const plan = require('../../../utils/connect-plan');

const body = (ctx) => ctx.request?.body?.data || ctx.request?.body || {};

function gateAdmin(ctx) {
  if (!isSaas()) return ctx.notFound('Not available'), false;
  if (!ctx.state.user) return ctx.unauthorized('Missing or invalid credentials'), false;
  if (!ctx.state.orgId) return ctx.forbidden('No active organization'), false;
  if (!canManageOrganizationProfile(ctx)) return ctx.forbidden('Only organization admins can manage Connect billing'), false;
  return true;
}
const guarded = (fn) => async (ctx) => {
  if (!gateAdmin(ctx)) return;
  try {
    await fn(ctx, { orgId: ctx.state.orgId, user: ctx.state.user });
  } catch (e) {
    if (e instanceof wallet.WalletError) { ctx.status = e.status; ctx.body = { data: null, error: { status: e.status, name: 'WalletError', message: e.message, details: { code: e.code } } }; return; }
    throw e;
  }
};

module.exports = () => ({
  overview: guarded(async (ctx, { orgId }) => {
    const w = await wallet.getWallet(orgId);
    const [seats, rates, chatbotLimit, sub] = await Promise.all([plan.seatUsage(strapi, orgId), wallet.ratesFor(orgId), plan.chatbotLimit(strapi, orgId), plan.connectSubscription(strapi, orgId)]);
    ctx.body = {
      data: {
        plan: sub ? { code: sub.planCode, name: sub.plan?.name || null, status: sub.status, periodEnd: sub.currentPeriodEnd || null, trialEnd: sub.trialEndDate || null } : null,
        seats,
        limits: { chatbots: chatbotLimit },
        wallet: {
          balancePaise: w.balancePaise, state: await wallet.walletState(orgId), thresholdsPaise: w.alertThresholdsPaise || wallet.DEFAULT_THRESHOLDS,
          ...topupLimits(), gstRate: GST_RATE,
        },
        rates: { perMessagePaise: rates, defaults: DEFAULT_RATES_PAISE, confirmed: RATES_CONFIRMED, note: 'Estimates only. Final per-message prices follow our WhatsApp provider rate card.' },
        payments: { enabled: razorpay.isConfigured(), testMode: razorpay.isTestMode() },
      },
    };
  }),
  transactions: guarded(async (ctx, { orgId }) => { ctx.body = { data: await wallet.listTransactions(orgId, ctx.query) }; }),
  statement: guarded(async (ctx, { orgId }) => {
    const s = await wallet.usageStatement(orgId, ctx.query.month);
    if (ctx.query.format === 'csv') {
      ctx.set('Content-Disposition', `attachment; filename="connect-wallet-${s.month}.csv"`);
      ctx.type = 'text/csv; charset=utf-8';
      ctx.body = wallet.statementCsv(s);
      return;
    }
    ctx.body = { data: s };
  }),
  saveSettings: guarded(async (ctx, { orgId }) => {
    const b = body(ctx);
    const w = await wallet.updateSettings(orgId, { alertThresholdsPaise: b.thresholdsPaise });
    ctx.body = { data: { thresholdsPaise: w.alertThresholdsPaise } };
  }),
  createTopup: guarded(async (ctx, { orgId, user }) => { ctx.body = { data: await topup.createTopup({ orgId, user, amountPaise: Number(body(ctx).amountPaise) }) }; }),
  verifyTopup: guarded(async (ctx, { orgId }) => {
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = body(ctx);
    const [payment] = await strapi.entityService.findMany('api::billing-payment.billing-payment', { filters: { razorpayOrderId: String(orderId || ''), organization: orgId, kind: 'wallet_topup' }, limit: 1 });
    if (!payment) return ctx.notFound('Payment not found.');
    if (!razorpay.verifyPaymentSignature({ orderId, paymentId, signature })) {
      return ctx.badRequest('We could not confirm this payment. If money was taken, the wallet is credited automatically within a few minutes.', { code: 'SIGNATURE_MISMATCH' });
    }
    const res = await topup.applyTopupPayment(payment.id, paymentId);
    ctx.body = { data: { ok: true, balancePaise: res.credit.balancePaise, invoiceNumber: res.payment.invoiceNumber, paymentId: payment.id } };
  }),
});
