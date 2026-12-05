'use strict';

/**
 * Fudge Connect prepaid wallet (C18, SaaS only).
 *
 * Append-only ledger (wallet-transaction) plus a balance on the wallet row, kept consistent:
 *   - every write runs under a per-organization lock and inside one DB transaction;
 *   - a debit is a single conditional UPDATE (balance >= amount), so even across processes
 *     two debits can never take the balance below zero;
 *   - `ref` is unique per organization (refKey), so the same ref twice is one entry.
 * Amounts are integer paise. Never touches WhatsApp sending: other tickets call the contract below.
 *
 * Contract for other tickets:
 *   canSpend(org, amountPaise)               -> boolean
 *   charge(org, amountPaise, { ref, reason, category, metadata })
 *        -> { ok, duplicate, balancePaise } | { ok:false, code:'INSUFFICIENT_BALANCE', balancePaise }
 *   credit(org, amountPaise, { ref, type, reason, metadata })
 *   walletState(org)                         -> 'ok' | 'low' | 'empty'   (campaigns pause on 'empty')
 * `org` is an organization id or a row with an id.
 */

const { resolveRates, CATEGORIES } = require('./connect-pricing');

const WALLET = 'api::connect-billing.wallet';
const TX = 'api::connect-billing.wallet-transaction';
const DEFAULT_THRESHOLDS = [50000, 0]; // below ₹500, and at ₹0
const MAX_PAISE = 2_000_000_000;

const orgIdOf = (org) => Number(org && typeof org === 'object' ? org.id : org);

class WalletError extends Error {
  constructor(message, code, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// One promise chain per organization: writes for the same org never interleave in this process.
const locks = new Map();
function withLock(orgId, fn) {
  const prev = locks.get(orgId) || Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => {});
  locks.set(orgId, tail);
  tail.then(() => { if (locks.get(orgId) === tail) locks.delete(orgId); });
  return run;
}

// Replaceable in tests so no real mail goes out.
const deps = { sendMail: (m) => require('./mailer').sendMail(m), notifyUsers: (a) => require('./notification-emitter').notifyUsers(strapi, a) };
function setDeps(next) { Object.assign(deps, next); }

function intAmount(v, { allowZero = false } = {}) {
  if (!Number.isSafeInteger(v) || v < (allowZero ? 0 : 1) || v > MAX_PAISE) {
    throw new WalletError('Amount must be a whole number of paise greater than zero.', 'BAD_AMOUNT');
  }
  return v;
}

async function ensureWallet(orgId) {
  const [found] = await strapi.db.query(WALLET).findMany({ where: { organization: orgId }, limit: 1 });
  if (found) return found;
  return strapi.db.query(WALLET).create({
    data: { organization: orgId, balancePaise: 0, alertThresholdsPaise: DEFAULT_THRESHOLDS, alertsFired: {}, rateOverridesPaise: {} },
  });
}

const getWallet = (org) => withLock(orgIdOf(org), () => ensureWallet(orgIdOf(org)));

async function getBalance(org) {
  const w = await getWallet(org);
  return w.balancePaise || 0;
}

const thresholdsOf = (w) => {
  const t = Array.isArray(w.alertThresholdsPaise) ? w.alertThresholdsPaise.filter((n) => Number.isInteger(n) && n >= 0) : DEFAULT_THRESHOLDS;
  return [...new Set(t)].sort((a, b) => b - a);
};
// "below ₹X" for X > 0, "at ₹0" for 0
const crossed = (balance, threshold) => (threshold === 0 ? balance <= 0 : balance < threshold);

function stateOf(w) {
  const balance = w.balancePaise || 0;
  if (balance <= 0) return 'empty';
  const top = thresholdsOf(w)[0] || 0;
  return top > 0 && balance < top ? 'low' : 'ok';
}

const walletState = async (org) => stateOf(await getWallet(org));

async function canSpend(org, amountPaise) {
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 0) return false;
  return (await getBalance(org)) >= amountPaise;
}

/** Posts one ledger entry. delta > 0 credits, < 0 debits. Idempotent by ref. */
function post(org, { type, delta, ref, reason, category, metadata }) {
  const orgId = orgIdOf(org);
  if (!orgId) throw new WalletError('Organization is required.', 'NO_ORG');
  if (!ref || typeof ref !== 'string') throw new WalletError('A ref is required so the entry can be made once.', 'NO_REF');
  const refKey = `${orgId}:${ref}`;

  return withLock(orgId, async () => {
    const wallet = await ensureWallet(orgId);
    const existing = await strapi.db.query(TX).findOne({ where: { refKey } });
    if (existing) return { ok: true, duplicate: true, balancePaise: wallet.balancePaise, transaction: existing };

    const meta = strapi.db.metadata.get(WALLET);
    const table = meta.tableName;
    const col = meta.attributes.balancePaise.columnName;
    let result;
    try {
      result = await strapi.db.transaction(async ({ trx }) => {
        const q = trx(table).where('id', wallet.id);
        const changed = delta < 0
          ? await q.andWhere(col, '>=', -delta).update({ [col]: trx.raw('?? - ?', [col, -delta]) })
          : await q.update({ [col]: trx.raw('?? + ?', [col, delta]) });
        if (!changed) throw new WalletError('Not enough wallet balance.', 'INSUFFICIENT_BALANCE', 402);
        const row = await trx(table).where('id', wallet.id).first(col);
        const balanceAfter = Number(row[col]);
        const transaction = await strapi.db.query(TX).create({
          data: {
            type, amountPaise: delta, balanceAfterPaise: balanceAfter, ref, refKey, category: category || null,
            reason: reason ? String(reason).slice(0, 250) : null, metadata: metadata || {}, organization: orgId, wallet: wallet.id,
          },
        });
        return { balanceAfter, transaction };
      });
    } catch (e) {
      if (e.code === 'INSUFFICIENT_BALANCE') return { ok: false, code: e.code, balancePaise: wallet.balancePaise };
      throw e;
    }
    await afterChange(orgId, wallet, result.balanceAfter);
    return { ok: true, duplicate: false, balancePaise: result.balanceAfter, transaction: result.transaction };
  });
}

/** Deduct amountPaise. Returns ok:false (never throws) when the balance is too low. */
async function charge(org, amountPaise, { ref, reason, category, metadata } = {}) {
  intAmount(amountPaise, { allowZero: true });
  if (amountPaise === 0) return { ok: true, duplicate: false, balancePaise: await getBalance(org), free: true };
  return post(org, { type: 'charge', delta: -amountPaise, ref, reason, category, metadata });
}

async function credit(org, amountPaise, { ref, type = 'topup', reason, metadata } = {}) {
  intAmount(amountPaise);
  if (!['topup', 'refund', 'adjustment'].includes(type)) throw new WalletError('Unknown credit type.', 'BAD_TYPE');
  return post(org, { type, delta: amountPaise, ref, reason, metadata });
}

// ---------------------------------------------------------------- low-balance alerts

/** Fires one alert per threshold crossing; re-arms once the balance is back above the threshold. */
async function afterChange(orgId, walletBefore, balance) {
  const fresh = await strapi.db.query(WALLET).findOne({ where: { id: walletBefore.id } });
  const fired = { ...(fresh.alertsFired || {}) };
  const toFire = [];
  for (const t of thresholdsOf(fresh)) {
    const key = String(t);
    if (crossed(balance, t)) {
      if (!fired[key]) { fired[key] = true; toFire.push(t); }
    } else if (fired[key]) {
      delete fired[key];
    }
  }
  if (JSON.stringify(fired) !== JSON.stringify(fresh.alertsFired || {})) {
    await strapi.db.query(WALLET).update({ where: { id: fresh.id }, data: { alertsFired: fired } });
  }
  // Only the most severe new crossing is sent (empty beats low).
  if (toFire.length) await sendAlert(orgId, balance, Math.min(...toFire));
}

async function adminRecipients(orgId) {
  const { MEMBERSHIP_UID, isAdminMembership } = require('./saas-org');
  const rows = await strapi.db.query(MEMBERSHIP_UID).findMany({
    where: { organization: orgId, isActive: true },
    populate: { role: true, user: true, organization: { populate: { owner: true } } },
  });
  return rows.filter((m) => m.user && isAdminMembership(m, m.user.id)).map((m) => m.user);
}

async function sendAlert(orgId, balance, threshold) {
  try {
    const empty = threshold === 0;
    const rupees = (p) => `₹${(p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    const title = empty ? 'WhatsApp wallet is empty' : 'WhatsApp wallet balance is low';
    const message = empty
      ? 'Your Fudge Connect wallet has run out. Campaigns pause until you top up.'
      : `Your Fudge Connect wallet is down to ${rupees(balance)}. Top up so campaigns keep sending.`;
    const users = await adminRecipients(orgId);
    await deps.notifyUsers({ userIds: users.map((u) => u.id), organizationId: orgId, type: 'warning', title, message, data: { app: 'connect', href: '/settings/billing' } });
    for (const u of users) {
      if (u.email) await deps.sendMail({ to: u.email, subject: `${title} · Fudge Connect`, text: message });
    }
  } catch (e) {
    strapi.log.warn('connect-wallet: low-balance alert failed: %s', e.message);
  }
}

// ---------------------------------------------------------------- settings

async function updateSettings(org, { alertThresholdsPaise, rateOverridesPaise }) {
  const orgId = orgIdOf(org);
  return withLock(orgId, async () => {
    const wallet = await ensureWallet(orgId);
    const data = {};
    if (alertThresholdsPaise !== undefined) {
      const list = Array.isArray(alertThresholdsPaise) ? alertThresholdsPaise : [];
      if (!list.length || list.length > 4 || !list.every((n) => Number.isInteger(n) && n >= 0 && n <= 100_000_000)) {
        throw new WalletError('Give 1 to 4 whole-paise thresholds, each 0 or more.', 'BAD_THRESHOLDS');
      }
      data.alertThresholdsPaise = [...new Set(list)].sort((a, b) => b - a);
      data.alertsFired = {}; // re-evaluated on the next balance change
    }
    if (rateOverridesPaise !== undefined) {
      const o = {};
      for (const c of CATEGORIES) if (Number.isInteger(rateOverridesPaise?.[c]) && rateOverridesPaise[c] >= 0) o[c] = rateOverridesPaise[c];
      data.rateOverridesPaise = o;
    }
    return strapi.db.query(WALLET).update({ where: { id: wallet.id }, data });
  });
}

const ratesFor = async (org) => resolveRates((await getWallet(org)).rateOverridesPaise);

// ---------------------------------------------------------------- reads

function txFilters(orgId, { type, category, from, to } = {}) {
  const where = { organization: orgId };
  if (type) where.type = type;
  if (category) where.category = category;
  const range = {};
  if (from && !Number.isNaN(Date.parse(from))) range.$gte = new Date(from);
  if (to && !Number.isNaN(Date.parse(to))) range.$lt = new Date(to);
  if (Object.keys(range).length) where.createdAt = range;
  return where;
}

const publicTx = (t) => ({
  id: t.id, type: t.type, amountPaise: t.amountPaise, balanceAfterPaise: t.balanceAfterPaise, ref: t.ref,
  category: t.category, reason: t.reason, metadata: t.metadata || {}, createdAt: t.createdAt,
});

async function listTransactions(org, query = {}) {
  const orgId = orgIdOf(org);
  const pageSize = Math.min(100, Math.max(1, parseInt(query.pageSize, 10) || 25));
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const where = txFilters(orgId, query);
  const [rows, total] = await Promise.all([
    strapi.db.query(TX).findMany({ where, orderBy: { id: 'desc' }, limit: pageSize, offset: (page - 1) * pageSize }),
    strapi.db.query(TX).count({ where }),
  ]);
  return { items: rows.map(publicTx), pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) } };
}

/** One calendar month (UTC): per-category usage plus top-ups and refunds. month = YYYY-MM. */
async function usageStatement(org, month) {
  const orgId = orgIdOf(org);
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(month || ''));
  const now = new Date();
  const year = m ? Number(m[1]) : now.getUTCFullYear();
  const mon = m ? Number(m[2]) - 1 : now.getUTCMonth();
  const start = new Date(Date.UTC(year, mon, 1));
  const end = new Date(Date.UTC(year, mon + 1, 1));
  const rows = await strapi.db.query(TX).findMany({
    where: { organization: orgId, createdAt: { $gte: start, $lt: end } }, orderBy: { id: 'asc' }, limit: 20000,
  });
  const byCategory = {};
  const totals = { topupPaise: 0, chargePaise: 0, refundPaise: 0, adjustmentPaise: 0, messages: 0 };
  for (const t of rows) {
    if (t.type === 'charge') {
      const c = (byCategory[t.category || 'other'] ||= { category: t.category || 'other', messages: 0, amountPaise: 0 });
      const n = Math.max(1, Number(t.metadata?.count) || 1);
      c.messages += n;
      c.amountPaise += -t.amountPaise;
      totals.chargePaise += -t.amountPaise;
      totals.messages += n;
    } else if (t.type === 'topup') totals.topupPaise += t.amountPaise;
    else if (t.type === 'refund') totals.refundPaise += t.amountPaise;
    else totals.adjustmentPaise += t.amountPaise;
  }
  return {
    month: `${year}-${String(mon + 1).padStart(2, '0')}`,
    categories: Object.values(byCategory),
    totals,
    openingPaise: rows.length ? rows[0].balanceAfterPaise - rows[0].amountPaise : (await getBalance(orgId)),
    closingPaise: rows.length ? rows[rows.length - 1].balanceAfterPaise : (await getBalance(orgId)),
    transactions: rows.map(publicTx),
  };
}

const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula injection
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function statementCsv(statement) {
  const head = ['Date (UTC)', 'Type', 'Category', 'Reason', 'Reference', 'Amount (INR)', 'Balance after (INR)'];
  const rupees = (p) => (p / 100).toFixed(2);
  const lines = [head, ...statement.transactions.map((t) => [
    new Date(t.createdAt).toISOString(), t.type, t.category || '', t.reason || '', t.ref, rupees(t.amountPaise), rupees(t.balanceAfterPaise),
  ])];
  return lines.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

module.exports = {
  WALLET, TX, WalletError, DEFAULT_THRESHOLDS, setDeps,
  getWallet, getBalance, canSpend, charge, credit, walletState, updateSettings, ratesFor,
  listTransactions, usageStatement, statementCsv,
};
