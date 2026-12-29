'use strict';

/**
 * Fudge People payroll arithmetic (pure, no database). India, monthly payroll, rupees.
 *
 * The statutory numbers below are DEFAULTS. Every one can be changed per organization in
 * People → Settings → Payroll, and they must be checked with a CA before the first real run.
 * Not covered: LWF, gratuity provision, HRA exemption (enter it in declared deductions),
 * income from a previous employer in the same year, surcharge above ₹50 lakh.
 */

const DEFAULT_RATES = {
  basicPct: 50, // basic as % of monthly CTC
  hraPct: 50, // HRA as % of basic
  pfEnabled: true,
  pfPct: 12,
  pfWageCeiling: 15000,
  esiEnabled: true,
  esiEmployeePct: 0.75,
  esiEmployerPct: 3.25,
  esiGrossCeiling: 21000,
  ptState: 'none',
  tdsEnabled: true,
  attendanceBased: false, // true = working days with no attendance and no leave are unpaid
};

/** Monthly professional tax slabs: [upTo, amount]; `feb` replaces the top slab in February. */
const PT_STATES = {
  none: { label: 'No professional tax', slabs: [] },
  maharashtra: { label: 'Maharashtra', slabs: [[7500, 0], [10000, 175], [Infinity, 200]], feb: 300, femaleExemptUpTo: 25000 },
  karnataka: { label: 'Karnataka', slabs: [[24999.99, 0], [Infinity, 200]], feb: 300 },
  gujarat: { label: 'Gujarat', slabs: [[12000, 0], [Infinity, 200]] },
  telangana: { label: 'Telangana', slabs: [[15000, 0], [20000, 150], [Infinity, 200]] },
  andhra_pradesh: { label: 'Andhra Pradesh', slabs: [[15000, 0], [20000, 150], [Infinity, 200]] },
  west_bengal: { label: 'West Bengal', slabs: [[10000, 0], [15000, 110], [25000, 130], [40000, 150], [Infinity, 200]] },
};

const NEW_SLABS = [[400000, 0], [800000, 5], [1200000, 10], [1600000, 15], [2000000, 20], [2400000, 25], [Infinity, 30]];
const OLD_SLABS = [[250000, 0], [500000, 5], [1000000, 20], [Infinity, 30]];

const r0 = (n) => Math.round(Number(n) || 0);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

const daysInMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
const monthDays = (month) => Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);

/** Months left in the Indian financial year, this one included (April = 12, March = 1). */
const fyMonthsLeft = (month) => {
  const m = Number(month.slice(5, 7));
  return m >= 4 ? 16 - m : 4 - m;
};
const fyStart = (month) => {
  const [y, m] = month.split('-').map(Number);
  return `${m >= 4 ? y : y - 1}-04`;
};

/** Whole months from one month to a later one: 2026-04 to 2026-11 is 7. */
const monthsBetween = (a, b) => Math.max(0, (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)));

/** Splits an annual CTC into monthly pay. Employer PF and ESI are inside the CTC. */
function splitCtc(annualCtc, rates = DEFAULT_RATES, { pfEnabled = true } = {}) {
  const ctc = num(annualCtc) / 12;
  const basic = r0((ctc * rates.basicPct) / 100);
  const employerPf = rates.pfEnabled && pfEnabled ? r0((Math.min(basic, rates.pfWageCeiling) * rates.pfPct) / 100) : 0;
  let gross = r0(ctc - employerPf);
  let employerEsi = 0;
  if (rates.esiEnabled) {
    const withEsi = r0((ctc - employerPf) / (1 + rates.esiEmployerPct / 100));
    if (withEsi <= rates.esiGrossCeiling) {
      employerEsi = gross - withEsi;
      gross = withEsi;
    }
  }
  const hra = Math.min(r0((basic * rates.hraPct) / 100), Math.max(0, gross - basic));
  return { basic, hra, special: Math.max(0, gross - basic - hra), gross, employerPf, employerEsi, monthlyCtc: r0(ctc) };
}

const grossOf = (c) => num(c?.basic) + num(c?.hra) + num(c?.special);

function professionalTax(gross, month, rates, gender) {
  const st = PT_STATES[rates.ptState];
  if (!st || !st.slabs.length || gross <= 0) return 0;
  if (gender === 'female' && st.femaleExemptUpTo && gross <= st.femaleExemptUpTo) return 0;
  const i = st.slabs.findIndex(([upTo]) => gross <= upTo);
  const amount = st.slabs[i][1];
  return i === st.slabs.length - 1 && st.feb && month.slice(5, 7) === '02' ? st.feb : amount;
}

const slabTax = (income, slabs) => {
  let tax = 0;
  let from = 0;
  for (const [upTo, pct] of slabs) {
    if (income > from) tax += ((Math.min(income, upTo) - from) * pct) / 100;
    from = upTo;
  }
  return tax;
};

/** Income tax for a year of salary, cess included. `deductions` (80C, HRA...) count in the old regime only. */
function annualTax(grossIncome, regime = 'new', deductions = 0) {
  const isNew = regime !== 'old';
  const taxable = Math.max(0, num(grossIncome) - (isNew ? 75000 : 50000 + num(deductions)));
  let tax = slabTax(taxable, isNew ? NEW_SLABS : OLD_SLABS);
  if (isNew) {
    if (taxable <= 1200000) tax = 0;
    else tax = Math.min(tax, taxable - 1200000); // marginal relief just above the rebate limit
  } else if (taxable <= 500000) tax = 0;
  return r0(tax * 1.04);
}

/** Tax to withhold this month: what is left of the projected year's tax, spread over the months left. */
function monthlyTds({ month, taxableThisMonth, regularMonthly, oneOff = 0, ytd = { gross: 0, tds: 0 }, regime, deductions = 0 }) {
  const left = fyMonthsLeft(month);
  const projected = num(ytd.gross) + taxableThisMonth + regularMonthly * (left - 1);
  const due = annualTax(projected, regime, deductions) - num(ytd.tds);
  if (!oneOff) return Math.max(0, r0(due / left));
  // Tax on a bonus is taken in the month it is paid, not spread out.
  const without = annualTax(projected - oneOff, regime, deductions);
  const extra = annualTax(projected, regime, deductions) - without;
  return Math.max(0, r0((without - num(ytd.tds)) / left + extra));
}

/**
 * One employee's pay for one month.
 * salaries: [{ effectiveFrom, components }]; the rate in force is applied day by day, so a raise or a
 * joining date in the middle of the month is pro-rated.
 */
function computePayslip({ month, rates = DEFAULT_RATES, employee = {}, salaries = [], lopDays = 0, adjustments = [], expenses = [], ytd }) {
  const all = monthDays(month);
  const sorted = [...salaries].sort((a, b) => String(a.effectiveFrom).localeCompare(String(b.effectiveFrom)));
  const inForce = (day) => sorted.filter((s) => String(s.effectiveFrom).slice(0, 10) <= day).pop();
  const employed = all.filter((d) => (!employee.joinedOn || d >= employee.joinedOn) && (!employee.exitOn || d <= employee.exitOn));
  const lop = Math.min(Math.max(0, num(lopDays)), employed.length);
  const share = employed.length ? (employed.length - lop) / employed.length : 0;
  const raw = { basic: 0, hra: 0, special: 0 };
  for (const day of employed) {
    const c = inForce(day)?.components;
    if (c) for (const k of Object.keys(raw)) raw[k] += num(c[k]) / all.length;
  }
  const earn = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, r0(v * share)]));
  const latest = employed.length ? inForce(employed[employed.length - 1])?.components : null;
  const fullGross = grossOf(latest);

  const extras = adjustments.filter((a) => a.type === 'earning').map((a) => ({ label: a.label, amount: r0(a.amount) }));
  const cuts = adjustments.filter((a) => a.type === 'deduction').map((a) => ({ label: a.label, amount: r0(a.amount) }));
  const oneOff = extras.reduce((s, x) => s + x.amount, 0);
  const regular = earn.basic + earn.hra + earn.special;
  const gross = regular + oneOff;

  const hasPf = rates.pfEnabled && employee.pfEnabled !== false;
  const pf = hasPf ? r0((Math.min(earn.basic, rates.pfWageCeiling) * rates.pfPct) / 100) : 0;
  const hasEsi = rates.esiEnabled && fullGross > 0 && fullGross <= rates.esiGrossCeiling;
  const esi = hasEsi ? Math.ceil((regular * rates.esiEmployeePct) / 100) : 0;
  const employerEsi = hasEsi ? Math.ceil((regular * rates.esiEmployerPct) / 100) : 0;
  const pt = professionalTax(gross, month, rates, employee.gender);
  const regime = employee.taxRegime === 'old' ? 'old' : 'new';
  const tds = rates.tdsEnabled && gross > 0
    ? monthlyTds({ month, taxableThisMonth: gross, regularMonthly: employee.exitOn && employee.exitOn <= all[all.length - 1] ? 0 : fullGross, oneOff, ytd, regime, deductions: employee.declaredDeductions })
    : 0;

  const other = cuts.reduce((s, x) => s + x.amount, 0);
  const deductions = pf + esi + pt + tds + other;
  const reimbursements = r0(expenses.reduce((s, x) => s + num(x.amount), 0));
  return {
    month,
    gross,
    deductions,
    reimbursements,
    netPay: gross - deductions + reimbursements,
    tds,
    breakdown: {
      daysInMonth: all.length,
      paidDays: employed.length - lop,
      lopDays: lop,
      earnings: [{ label: 'Basic', amount: earn.basic }, { label: 'House rent allowance', amount: earn.hra }, { label: 'Special allowance', amount: earn.special }, ...extras].filter((x) => x.amount),
      deductions: [{ label: 'Provident fund', key: 'pf', amount: pf }, { label: 'ESI', key: 'esi', amount: esi }, { label: 'Professional tax', key: 'pt', amount: pt }, { label: 'Income tax (TDS)', key: 'tds', amount: tds }, ...cuts].filter((x) => x.amount),
      employer: { pf, esi: employerEsi },
      statutory: { pf, esi, pt, tds, other },
      regime,
    },
  };
}

/** Totals and a balanced journal for a run. Ready for Fudge Books or an accountant. */
function summarizeRun(slips) {
  const sum = (f) => slips.reduce((s, x) => s + num(f(x)), 0);
  const st = (k) => sum((x) => x.breakdown.statutory[k]);
  const em = (k) => sum((x) => x.breakdown.employer[k]);
  const totals = {
    employees: slips.length,
    gross: sum((x) => x.gross), deductions: sum((x) => x.deductions), reimbursements: sum((x) => x.reimbursements), netPay: sum((x) => x.netPay),
    pf: st('pf'), esi: st('esi'), pt: st('pt'), tds: st('tds'), other: st('other'), employerPf: em('pf'), employerEsi: em('esi'),
  };
  totals.employerCost = totals.gross + totals.employerPf + totals.employerEsi;
  const journal = [
    { account: 'Salaries and wages', debit: totals.gross },
    { account: 'Employer PF contribution', debit: totals.employerPf },
    { account: 'Employer ESI contribution', debit: totals.employerEsi },
    { account: 'Employee expense claims', debit: totals.reimbursements },
    { account: 'PF payable', credit: totals.pf + totals.employerPf },
    { account: 'ESI payable', credit: totals.esi + totals.employerEsi },
    { account: 'Professional tax payable', credit: totals.pt },
    { account: 'TDS payable', credit: totals.tds },
    { account: 'Staff recoveries', credit: totals.other },
    { account: 'Salaries payable', credit: totals.netPay },
  ].filter((l) => l.debit || l.credit);
  return { totals, journal };
}

/** Does an adjustment apply in this month? months > 1 repeats it from startMonth. */
function adjustmentApplies(a, month) {
  const idx = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
  const n = idx(month) - idx(a.startMonth);
  return n >= 0 && n < Math.max(1, num(a.months) || 1);
}

module.exports = { DEFAULT_RATES, PT_STATES, daysInMonth, monthDays, fyMonthsLeft, fyStart, monthsBetween, splitCtc, grossOf, professionalTax, annualTax, monthlyTds, computePayslip, summarizeRun, adjustmentApplies };
