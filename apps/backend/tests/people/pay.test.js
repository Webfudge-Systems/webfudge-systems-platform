'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const P = require('../../src/utils/people/pay');
const T = require('../../src/utils/people/time');

const R = P.DEFAULT_RATES;
const salary = (ctc, from = '2024-04-01', rates = R) => ({ effectiveFrom: from, components: P.splitCtc(ctc, rates) });

test('a CTC splits into pay plus the employer share, and adds back up', () => {
  const c = P.splitCtc(1200000);
  assert.equal(c.basic, 50000);
  assert.equal(c.employerPf, 1800); // 12% of the 15,000 ceiling
  assert.equal(c.gross + c.employerPf + c.employerEsi, c.monthlyCtc);
  assert.equal(c.basic + c.hra + c.special, c.gross);
  const low = P.splitCtc(240000);
  assert.ok(low.employerEsi > 0 && low.gross <= 21000);
  assert.equal(low.gross + low.employerPf + low.employerEsi, 20000);
});

test('new-regime tax: nothing at 12 lakh taxable, marginal relief just above, slabs further up', () => {
  assert.equal(P.annualTax(1275000), 0);
  assert.equal(P.annualTax(1285000), 10400); // 10,000 over the limit, plus 4% cess
  assert.equal(P.annualTax(2475000), Math.round(300000 * 1.04));
  assert.equal(P.annualTax(550000, 'old'), 0);
  assert.equal(P.annualTax(1050000, 'old', 150000), Math.round((12500 + 70000) * 1.04));
});

test('tax withheld over a full year adds up to the year’s tax', () => {
  const months = ['04', '05', '06', '07', '08', '09', '10', '11', '12'].map((m) => `2026-${m}`).concat(['2027-01', '2027-02', '2027-03']);
  const ytd = { gross: 0, tds: 0 };
  for (const month of months) {
    const s = P.computePayslip({ month, salaries: [salary(2400000)], ytd, adjustments: month === '2026-10' ? [{ type: 'earning', label: 'Bonus', amount: 100000 }] : [] });
    ytd.gross += s.gross;
    ytd.tds += s.tds;
  }
  assert.ok(Math.abs(ytd.tds - P.annualTax(ytd.gross)) <= 12, `${ytd.tds} vs ${P.annualTax(ytd.gross)}`);
});

test('joining mid-month, a raise mid-month and unpaid days are pro-rated', () => {
  const full = P.computePayslip({ month: '2026-06', salaries: [salary(1200000)] });
  const joined = P.computePayslip({ month: '2026-06', salaries: [salary(1200000)], employee: { joinedOn: '2026-06-16' } });
  assert.equal(joined.breakdown.paidDays, 15);
  assert.ok(Math.abs(joined.gross - full.gross / 2) <= 2);
  const lop = P.computePayslip({ month: '2026-06', salaries: [salary(1200000)], lopDays: 3 });
  assert.ok(Math.abs(lop.gross - full.gross * 0.9) <= 2);
  const raise = P.computePayslip({ month: '2026-06', salaries: [salary(1200000), salary(2400000, '2026-06-16')] });
  const higher = P.computePayslip({ month: '2026-06', salaries: [salary(2400000)] });
  assert.ok(Math.abs(raise.gross - (full.gross + higher.gross) / 2) <= 2);
  assert.equal(P.computePayslip({ month: '2026-06', salaries: [salary(1200000)], employee: { exitOn: '2026-05-31' } }).gross, 0);
});

test('professional tax follows the state, and the February top-up', () => {
  const r = { ...R, ptState: 'maharashtra' };
  assert.equal(P.professionalTax(50000, '2026-06', r), 200);
  assert.equal(P.professionalTax(50000, '2027-02', r), 300);
  assert.equal(P.professionalTax(20000, '2026-06', r, 'female'), 0);
  assert.equal(P.professionalTax(50000, '2026-06', R), 0);
});

test('the journal balances, with expenses and recoveries in the run', () => {
  const slips = [1200000, 240000, 3000000].map((ctc, i) => P.computePayslip({ month: '2026-06', rates: { ...R, ptState: 'karnataka' }, salaries: [salary(ctc)], expenses: i ? [] : [{ amount: 1500 }], adjustments: i ? [] : [{ type: 'deduction', label: 'Advance', amount: 5000 }] }));
  const { totals, journal } = P.summarizeRun(slips);
  const sum = (k) => journal.reduce((s, l) => s + (l[k] || 0), 0);
  assert.equal(sum('debit'), sum('credit'));
  assert.equal(totals.netPay, totals.gross - totals.deductions + 1500);
});

test('repeating adjustments cover their months only', () => {
  const a = { startMonth: '2026-11', months: 3 };
  assert.deepEqual(['2026-10', '2026-11', '2027-01', '2027-02'].map((m) => P.adjustmentApplies(a, m)), [false, true, true, false]);
});

test('leave days skip weekly offs and holidays; balances accrue and carry forward', () => {
  const cal = { weeklyOffs: [0, 6], holidays: [{ date: '2026-08-14' }, { date: '2026-08-13', location: 'Delhi' }], location: 'Pune' };
  assert.equal(T.requestDays({ fromDate: '2026-08-12', toDate: '2026-08-17' }, cal), 3); // Wed, Thu, Mon
  assert.equal(T.requestDays({ fromDate: '2026-08-12', toDate: '2026-08-12', halfDay: true }, cal), 0.5);
  const type = { annualDays: 12, accrual: 'monthly', carryForwardMax: 5 };
  const b = T.leaveBalance({ type, joinedOn: '2020-01-01', trackedFrom: '2025-02-01', opening: 2, requests: [{ fromDate: '2026-03-02', toDate: '2026-03-03', status: 'approved' }], cal, today: '2026-06-15' });
  assert.deepEqual([b.carried, b.granted, b.used, b.available], [5, 6, 2, 9]);
  const joiner = T.leaveBalance({ type, joinedOn: '2026-05-10', trackedFrom: '2026-05-10', requests: [], cal, today: '2026-06-15' });
  assert.equal(joiner.available, 2);
});

test('days and times use the office time zone', () => {
  assert.equal(T.localDay('2026-06-30T20:00:00Z'), '2026-07-01');
  assert.equal(T.atLocal('2026-07-01', '09:30').toISOString(), '2026-07-01T04:00:00.000Z');
  assert.equal(T.isLate('2026-07-01T04:16:00Z', { startTime: '09:30', graceMinutes: 15 }), true);
  assert.equal(T.isLate('2026-07-01T04:15:00Z', { startTime: '09:30', graceMinutes: 15 }), false);
  assert.equal(T.isDay('2026-02-30'), false);
});

test('ID details round-trip encrypted, are masked, and survive a key change', () => {
  const S = require('../../src/utils/people/secure');
  const k1 = crypto.randomBytes(32).toString('base64');
  process.env.CONNECT_CREDENTIALS_KEY = k1;
  delete process.env.PEOPLE_DATA_KEY;
  const blob = S.encrypt({ pan: 'ABCDE1234F', bankAccount: '123456789012' });
  assert.ok(!blob.includes('ABCDE'));
  process.env.PEOPLE_DATA_KEY = crypto.randomBytes(32).toString('base64');
  assert.equal(S.decrypt(blob).pan, 'ABCDE1234F');
  assert.equal(S.mask({ bankAccount: '123456789012' }).bankAccount, '••••9012');
});

test('income tax counts what was paid earlier in the year', () => {
  assert.equal(P.monthsBetween('2026-04', '2026-11'), 7);
  assert.equal(P.monthsBetween('2026-04', '2027-01'), 9);
  assert.equal(P.monthsBetween('2026-11', '2026-04'), 0);
  // 2.5 lakh a month from November: five months alone stay under the rebate, the whole year does not.
  const nov = { month: '2026-11', taxableThisMonth: 250000, regularMonthly: 250000, regime: 'new' };
  assert.equal(P.monthlyTds(nov), 0);
  const whole = P.monthlyTds({ ...nov, ytd: { gross: 1750000, tds: 0 } });
  assert.equal(whole, Math.round(P.annualTax(3000000) / 5));
});
