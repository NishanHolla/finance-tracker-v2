import { cashSpending } from '../tags/resolve';
import { Prisma } from '@prisma/client';
import { calculateAccountBalance, emptyTotals } from './account-balances';

export const AUDIT_CATEGORIES = ['INCOME', 'EXPENSE', 'TAX', 'REFUND', 'CARD_PAYMENT', 'TRANSFER', 'SAVINGS', 'INVESTMENT', 'LOAN_PRINCIPAL', 'IGNORE', 'UNCLASSIFIED'] as const;
export const AUDIT_EVENTS = ['INCOME', 'TAX', 'SPENDING', 'VALUATION_GAIN', 'OTHER_INFLOW', 'OTHER_OUTFLOW', 'PF_WITHDRAWAL', 'PF_INTEREST'] as const;
const D = (x: any) => new Prisma.Decimal(x ?? 0);
const money = (x: any) => Number(D(x).toDecimalPlaces(2));
const day = (x: any) => new Date(typeof x === 'string' && x.length === 10 ? x + 'T00:00:00Z' : x);
const iso = (x: Date) => x.toISOString().slice(0, 10);
const maxDate = (...dates: Date[]) => new Date(Math.max(...dates.map(d => d.getTime())));
const minDate = (...dates: Date[]) => new Date(Math.min(...dates.map(d => d.getTime())));

export function todayInIndia() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  return ['year', 'month', 'day'].map(type => parts.find(p => p.type === type)!.value).join('-');
}

export function projectPayroll(jobs: any[], start: Date, end: Date) {
  const rows: any[] = [];
  for (const job of jobs) {
    const from = maxDate(day(job.startDate), start), to = minDate(job.endDate ? day(job.endDate) : end, end);
    if (to < from) continue;
    let cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
    while (cursor <= to) {
      const last = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0));
      const firstActive = maxDate(cursor, from), lastActive = minDate(last, to);
      const activeDays = Math.round((lastActive.getTime() - firstActive.getTime()) / 86400000) + 1;
      const fraction = D(activeDays).div(last.getUTCDate());
      const month = iso(cursor).slice(0, 7);
      const actual = job.months?.find((m: any) => m.month === month);
      const amounts: any = {};
      for (const [field, monthly] of [['gross', 'monthlyGross'], ['tax', 'monthlyTax'], ['employeePF', 'monthlyEmployeePF'], ['employerPF', 'monthlyEmployerPF'], ['otherDeductions', 'monthlyOtherDeductions']]) amounts[field] = money(actual ? actual[field] : D(job[monthly]).times(fraction));
      rows.push({ jobId: job.id, employer: job.employer, month, ...amounts, takeHome: money(D(amounts.gross).minus(amounts.tax).minus(amounts.employeePF).minus(amounts.otherDeductions)), actual: Boolean(actual), notes: actual?.notes ?? '', activeDays, calendarDays: last.getUTCDate() });
      cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
    }
  }
  return rows.sort((a, b) => b.month.localeCompare(a.month) || a.jobId - b.jobId);
}

export function ledgerCategory(tx: any) {
  if (tx.transferGroup) return 'TRANSFER';
  if (tx.effectiveTag) return tx.effectiveTag.category;
  if (/^(transfer|repayment)_/.test(tx.referenceId ?? '')) return 'TRANSFER';
  if (/^emi_/.test(tx.referenceId ?? '')) return 'LOAN_PRINCIPAL';
  return tx.auditLabel?.category ?? 'UNCLASSIFIED';
}

export function buildAuditReport(input: { profile: any; jobs: any[]; events: any[]; transactions: any[]; accounts: any[]; goldRate: any; stagingCount: number; answers: any[]; asOf: string }) {
  const { profile, jobs, accounts, goldRate } = input;
  const asOf = day(input.asOf), until = new Date(asOf.getTime() + 86400000);
  const earliestJob = jobs.length ? minDate(...jobs.map(j => day(j.startDate))) : asOf;
  const start = profile?.openingDate ? day(profile.openingDate) : earliestJob;
  const payrollRows = projectPayroll(jobs, start, asOf);
  const sumPayroll = (key: string) => money(payrollRows.reduce((sum, row) => sum.plus(row[key]), D(0)));
  const events = input.events.filter(e => day(e.date) >= start && day(e.date) < until);
  const sumEvent = (kind: string) => events.filter(e => e.kind === kind).reduce((sum, e) => sum.plus(e.amount), D(0));
  const gross = D(sumPayroll('gross')).plus(sumEvent('INCOME'));
  const taxes = D(sumPayroll('tax')).plus(sumEvent('TAX'));
  const employeePF = D(sumPayroll('employeePF')), employerPF = D(sumPayroll('employerPF'));
  const deductions = D(sumPayroll('otherDeductions'));
  const takeHome = gross.minus(taxes).minus(employeePF).minus(deductions);
  const openingFields = ['openingCash', 'openingInvestments', 'openingPF', 'openingLiabilities'];
  const closingFields = ['reportedCash', 'reportedInvestments', 'reportedPF', 'reportedLiabilities'];
  const openingComplete = Boolean(profile?.openingDate) && openingFields.every(k => profile[k] != null);
  const closingComplete = Boolean(profile?.reportedOn) && closingFields.every(k => profile[k] != null) && iso(day(profile.reportedOn)) === input.asOf;
  const openingNetWorth = openingComplete ? D(profile.openingCash).plus(profile.openingInvestments).plus(profile.openingPF).minus(profile.openingLiabilities) : null;
  const closingNetWorth = closingComplete ? D(profile.reportedCash).plus(profile.reportedInvestments).plus(profile.reportedPF).minus(profile.reportedLiabilities) : null;
  const valuationGains = sumEvent('VALUATION_GAIN');
  // Employee PF remains an asset: do not deduct it again from the wealth equation.
  const resources = gross.plus(employerPF).minus(taxes).minus(deductions).plus(valuationGains).plus(sumEvent('OTHER_INFLOW')).plus(sumEvent('PF_INTEREST')).minus(sumEvent('OTHER_OUTFLOW'));
  const impliedSpending = openingNetWorth != null && closingNetWorth != null ? openingNetWorth.plus(resources).minus(closingNetWorth) : null;
  const allPosted = input.transactions.filter(t => t.status === 'POSTED' && day(t.timestamp) < until);
  const periodTxns = allPosted.filter(t => day(t.timestamp) >= start);
  const ledger: any = { income: D(0), expense: D(0), tax: D(0), refunds: D(0), cardPayments: D(0), unclassifiedCredits: D(0), unclassifiedDebits: D(0), excluded: 0, nonInr: 0 };
  for (const t of periodTxns) {
    if (t.currency !== 'INR') { ledger.nonInr++; continue; }
    const category = ledgerCategory(t);
    if (category === 'INCOME') ledger.income = ledger.income.plus(t.amount);
    else if (category === 'EXPENSE') ledger.expense = ledger.expense.plus(t.amount);
    else if (category === 'TAX') ledger.tax = ledger.tax.plus(t.amount);
    else if (category === 'REFUND') ledger.refunds = ledger.refunds.plus(t.amount);
    else if (category === 'CARD_PAYMENT') ledger.cardPayments = ledger.cardPayments.plus(t.amount);
    else if (category === 'UNCLASSIFIED') ledger[t.direction === 'CREDIT' ? 'unclassifiedCredits' : 'unclassifiedDebits'] = ledger[t.direction === 'CREDIT' ? 'unclassifiedCredits' : 'unclassifiedDebits'].plus(t.amount);
    else ledger.excluded++;
  }
  const confirmedSpending = ledger.expense.minus(ledger.refunds);
  const manualSpending = sumEvent('SPENDING');
  let trackedCash = D(0), trackedInvestments = D(0), trackedLiabilities = D(0);
  const accountTotals = new Map<number, ReturnType<typeof emptyTotals>>();
  for (const t of allPosted) {
    if (t.currency !== 'INR') continue;
    const row = accountTotals.get(t.accountId) ?? emptyTotals();
    const direction = t.direction === 'DEBIT' ? 'debit' : 'credit';
    row[direction] = row[direction].plus(t.amount);
    accountTotals.set(t.accountId, row);
  }
  for (const a of accounts) {
    if (a.openedOn && day(a.openedOn) >= until) continue;
    if (!a.isActive && a.closedOn && day(a.closedOn) < until) continue;
    if (!a.isActive && !a.closedOn) continue;
    const totals = accountTotals.get(a.id) ?? emptyTotals();
    const result = calculateAccountBalance(a, totals, goldRate);
    if (['CREDIT_CARD', 'LOAN'].includes(a.product.type)) trackedLiabilities = trackedLiabilities.plus(result.balance).plus(a.product.type === 'CREDIT_CARD' ? result.emiBlocked : 0);
    else if (['GOLD', 'FD', 'DEMAT'].includes(a.product.type)) trackedInvestments = trackedInvestments.plus(result.balance);
    else trackedCash = trackedCash.plus(result.balance);
  }
  const questions: any[] = [];
  const ask = (key: string, title: string, detail: string, context: string, severity = 'review') => {
    const prior = input.answers.find(a => a.key === key);
    questions.push({ key, title, detail, context, severity, answer: prior?.context === context ? prior.answer : '', previousAnswer: prior?.context !== context ? prior?.answer ?? '' : '' });
  };
  if (!openingComplete) ask('opening', 'What did you own and owe at the opening date?', 'Enter opening cash, investments, PF and liabilities. Enter zero explicitly when appropriate; blanks mean unknown.', 'missing-opening', 'missing');
  if (!jobs.length) ask('jobs', 'Which jobs and monthly salary figures should be included?', 'Add employers and pay schedules, including earlier jobs. Actual month entries can replace estimates.', 'no-jobs', 'missing');
  if (!closingComplete) ask('closing', 'What are your actual savings, investments, PF and debts at the cutoff?', 'Enter all four reported balances with the audit cutoff date. Implied spending stays unavailable until these and opening balances are complete.', `missing-closing-${input.asOf}`, 'missing');
  for (let i = 0; i < jobs.length; i++) for (let j = i + 1; j < jobs.length; j++) {
    const first = maxDate(day(jobs[i].startDate), day(jobs[j].startDate), start);
    const last = minDate(jobs[i].endDate ? day(jobs[i].endDate) : asOf, jobs[j].endDate ? day(jobs[j].endDate) : asOf, asOf);
    if (first <= last) ask(`overlap-${jobs[i].id}-${jobs[j].id}`, 'Were these jobs or salary schedules active at the same time?', `${jobs[i].employer} and ${jobs[j].employer} overlap from ${iso(first)} to ${iso(last)}. Both are included. End the old schedule if this represents a pay rise.`, `${jobs[i].id}:${jobs[j].id}:${iso(first)}:${iso(last)}`);
  }
  const estimates = payrollRows.filter(r => !r.actual).length;
  if (estimates) ask('payroll', `Can you confirm ${estimates} estimated salary months?`, 'Estimates use monthly salary prorated by active calendar days. Bonuses, unpaid leave, tax changes and partial-month payroll can differ; add actual month overrides.', `${estimates}:${sumPayroll('gross')}:${sumPayroll('tax')}`);
  if (periodTxns.some(t => ledgerCategory(t) === 'UNCLASSIFIED')) ask('classification', 'Which statement entries are income, spending, refunds or transfers?', `Unclassified credits ₹${money(ledger.unclassifiedCredits)}; debits ₹${money(ledger.unclassifiedDebits)}. Classify them below before comparing confirmed flows.`, `${money(ledger.unclassifiedCredits)}:${money(ledger.unclassifiedDebits)}`, 'missing');
  if (gross.gt(0)) {
    const difference = takeHome.minus(ledger.income);
    if (difference.abs().gt(1)) ask('salary-gap', 'Are salary deposits or other income missing from the statements?', `Estimated take-home ₹${money(takeHome)} versus confirmed statement income ₹${money(ledger.income)}. Difference ₹${money(difference)}. Consider salary payment dates, missing accounts, deductions and unclassified credits.`, String(money(difference)));
  }
  if (profile?.reportedOn && iso(day(profile.reportedOn)) === input.asOf) {
    for (const [key, reported, tracked] of [['cash', profile.reportedCash, trackedCash], ['investments', profile.reportedInvestments, trackedInvestments], ['liabilities', profile.reportedLiabilities, trackedLiabilities]] as const) {
      if (reported == null) continue;
      const gap = D(reported).minus(tracked);
      if (gap.abs().gt(1)) ask(`balance-${key}`, `Which ${key} balances explain the difference?`, `Reported ₹${money(reported)}; main tracker ₹${money(tracked)}; gap ₹${money(gap)}. Check missing accounts, opening balances and valuation dates.`, String(money(gap)));
    }
  }
  if (impliedSpending != null) {
    const gap = impliedSpending.minus(confirmedSpending);
    if (gap.abs().gt(1)) ask('spending-gap', 'What explains spending not matched to the statements?', `Wealth-based implied spending ₹${money(impliedSpending)} versus confirmed statement spending ₹${money(confirmedSpending)}; gap ₹${money(gap)}. Check cash spending, missing statements, taxes, PF, investment gains, gifts and loans.`, String(money(gap)));
    if (impliedSpending.lt(0)) ask('negative-spending', 'Is an income source, opening asset or valuation gain missing?', 'The reconciliation implies negative spending. This is an inconsistency to investigate, not negative living costs.', String(money(impliedSpending)), 'missing');
  }
  const pfEstimate = profile?.openingPF != null ? D(profile.openingPF).plus(employeePF).plus(employerPF).plus(sumEvent('PF_INTEREST')).minus(sumEvent('PF_WITHDRAWAL')) : null;
  if (profile?.reportedPF != null && pfEstimate != null && D(profile.reportedPF).minus(pfEstimate).abs().gt(1)) ask('pf-gap', 'Does your PF balance include interest, transfers or withdrawals?', `Opening PF plus contributions and entered interest minus withdrawals gives ₹${money(pfEstimate)}; reported PF is ₹${money(profile.reportedPF)}. No PF interest is assumed.`, `${money(pfEstimate)}:${money(profile.reportedPF)}`);
  ask('bank-only', 'Are card purchases or other statement periods missing?', 'The comparison uses bank statements only. Card bill payments are tracked separately and do not reveal individual card purchases or current card dues. Legacy entries are excluded from bank-statement flows; re-import their bank statements. Check statement coverage and opening balances before treating totals as complete.', input.asOf);
  if (input.stagingCount) ask('staging', 'Have all parsed statement rows been reviewed and imported?', `${input.stagingCount} parsed statement rows exist separately from posted tracker transactions. They are not counted twice in this audit.`, String(input.stagingCount));
  if (ledger.nonInr) ask('currency', 'What INR conversion should be used for foreign-currency entries?', `${ledger.nonInr} non-INR entries are excluded from income and spending comparisons until converted.`, String(ledger.nonInr));
  if (accounts.some(a => ['GOLD', 'DEMAT', 'FD'].includes(a.product.type)) && input.asOf !== todayInIndia()) ask('valuation-date', 'Do you have investment values from the audit cutoff date?', 'The main tracker stores latest investment values, not a historical valuation series. Use dated reported balances for historical reconciliation.', input.asOf);
  return {
    start: iso(start), asOf: input.asOf, payrollRows,
    summary: { bankCashSpending: money(periodTxns.filter(t=>t.currency==='INR').reduce((sum,t)=>sum.plus(cashSpending(t)),D(0))), unmarkedSpending: money(periodTxns.filter(t=>t.currency==='INR'&&t.direction==='DEBIT'&&t.effectiveTag?.isUnmarkedSpending).reduce((sum,t)=>sum.plus(t.amount),D(0))), confirmedCardPayments: money(ledger.cardPayments), grossEarnings: money(gross), taxesPaidEstimate: money(taxes), employeePF: money(employeePF), employerPF: money(employerPF), otherDeductions: money(deductions), takeHomeEstimate: money(takeHome), pfEstimate: pfEstimate == null ? null : money(pfEstimate), openingNetWorth: openingNetWorth == null ? null : money(openingNetWorth), reportedNetWorth: closingNetWorth == null ? null : money(closingNetWorth), wealthGrowth: openingNetWorth == null || closingNetWorth == null ? null : money(closingNetWorth.minus(openingNetWorth)), impliedSpending: impliedSpending == null ? null : money(impliedSpending), declaredSpending: money(manualSpending), confirmedStatementSpending: money(confirmedSpending), confirmedStatementIncome: money(ledger.income), confirmedStatementTax: money(ledger.tax), trackedCash: money(trackedCash), trackedInvestments: money(trackedInvestments), trackedLiabilities: money(trackedLiabilities), estimatedMonths: estimates, actualMonths: payrollRows.length - estimates, unclassifiedCredits: money(ledger.unclassifiedCredits), unclassifiedDebits: money(ledger.unclassifiedDebits) },
    questions, ledgerRows: periodTxns.map(t => ({ id: t.id, accountId:t.accountId,paymentInstrumentId:t.paymentInstrumentId,paymentInstrument:t.paymentInstrument,paymentChannelOverride:t.paymentChannelOverride,...t.effectiveChannel, sourceStatementId:t.sourceStatementId, date: iso(day(t.timestamp)), account: t.account?.nickname ?? t.account?.product?.name ?? String(t.accountId), description: t.notes ?? t.merchant?.name ?? '', amount: money(t.amount), direction: t.direction, currency: t.currency, ...t.effectiveTag, category: ledgerCategory(t), spendingCategory: t.effectiveTag?.spendingCategory ?? t.auditLabel?.spendingCategory ?? t.merchant?.category?.name ?? null, automatic: Boolean(t.transferGroup) || /^(transfer|repayment|emi)_/.test(t.referenceId ?? '') })).sort((a, b) => b.date.localeCompare(a.date)),
  };
}
