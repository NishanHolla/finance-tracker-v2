import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { buildAuditReport, projectPayroll, ledgerCategory } from '../lib/services/audit-report';
import { auditDate, salaryValues } from '../lib/services/audit-validation';
import { auditFileType, auditFilePath } from '../lib/services/audit-files';
const d = (s: string) => new Date(s+'T00:00:00Z');
const job = (changes: any = {}) => ({ id: 1, employer: 'Test job', startDate: d('2026-01-01'), endDate: null, monthlyGross: '10000', monthlyTax: '1000', monthlyEmployeePF: '500', monthlyEmployerPF: '500', monthlyOtherDeductions: '0', months: [], ...changes });
const input = (changes: any = {}) => ({ profile: { openingDate:d('2026-01-01'), openingCash:'0', openingInvestments:'0', openingPF:'0', openingLiabilities:'0', reportedOn:d('2026-01-31'), reportedCash:'6500', reportedInvestments:'0', reportedPF:'1000', reportedLiabilities:'0' }, jobs:[job()], events:[], transactions:[], accounts:[], goldRate:null, stagingCount:0, answers:[], asOf:'2026-01-31', ...changes });
const tx = (changes:any={}) => ({ id:1, accountId:1, timestamp:d('2026-01-20'), status:'POSTED', currency:'INR', amount:new Prisma.Decimal('100'), direction:'DEBIT', referenceId:null, ...changes });

describe('audit estimates and reconciliation', () => {
  it('counts employee PF as retained wealth and employer PF as additional compensation', () => {
    const report=buildAuditReport(input());
    expect(report.summary).toMatchObject({grossEarnings:10000,taxesPaidEstimate:1000,takeHomeEstimate:8500,employeePF:500,employerPF:500,pfEstimate:1000,reportedNetWorth:7500,impliedSpending:2000});
  });
  it('prorates partial months by active calendar days, including leap years', () => {
    const rows=projectPayroll([job({startDate:d('2024-02-15'),monthlyGross:'2900',monthlyTax:'0',monthlyEmployeePF:'0',monthlyEmployerPF:'0'})],d('2024-02-01'),d('2024-02-29'));
    expect(rows[0]).toMatchObject({gross:1500,activeDays:15,calendarDays:29,actual:false});
  });
  it('actual monthly totals replace rather than add to the schedule', () => {
    const months=[{month:'2026-01',gross:'12000',tax:'1500',employeePF:'600',employerPF:'600',otherDeductions:'100',notes:'Bonus'}];
    const report=buildAuditReport(input({jobs:[job({months})]}));
    expect(report.summary).toMatchObject({grossEarnings:12000,takeHomeEstimate:9800,actualMonths:1,estimatedMonths:0});
    expect(report.payrollRows[0].notes).toBe('Bonus');
  });
  it('does not invent opening/closing balances or implied spending when information is missing', () => {
    const report=buildAuditReport(input({profile:null}));
    expect(report.summary.impliedSpending).toBeNull();expect(report.summary.pfEstimate).toBeNull();
    expect(report.questions.map(q=>q.key)).toContain('opening');
    expect(report.questions.map(q=>q.key)).toContain('closing');
  });
  it('compares only classified posted flows and excludes internal transfers and principal repayments', () => {
    const transactions=[tx({auditLabel:{category:'EXPENSE'},amount:new Prisma.Decimal('300')}),tx({id:2,direction:'CREDIT',auditLabel:{category:'REFUND'},amount:new Prisma.Decimal('50')}),tx({id:3,referenceId:'transfer_abc',amount:new Prisma.Decimal('1000')}),tx({id:4,referenceId:'repayment_abc',amount:new Prisma.Decimal('500')}),tx({id:5,referenceId:'emi_1_1'}),tx({id:6,direction:'CREDIT',amount:new Prisma.Decimal('9000')}),tx({id:7,status:'PENDING',auditLabel:{category:'EXPENSE'}})];
    const r=buildAuditReport(input({transactions}));expect(r.summary.confirmedStatementSpending).toBe(250);expect(r.summary.confirmedStatementIncome).toBe(0);expect(r.summary.unclassifiedCredits).toBe(9000);
    expect(ledgerCategory(tx({referenceId:'transfer_x',auditLabel:{category:'EXPENSE'}}))).toBe('TRANSFER');
  });
  it('treats PF withdrawals as movement between assets rather than spending or extra earnings', () => {
    const events=[{kind:'PF_WITHDRAWAL',date:d('2026-01-10'),amount:'200'}];
    const r=buildAuditReport(input({events}));expect(r.summary.pfEstimate).toBe(800);expect(r.summary.grossEarnings).toBe(10000);expect(r.summary.impliedSpending).toBe(2000);
  });
  it('keeps manual spending separate and includes signed valuation adjustments in reconciliation', () => {
    const events=[{kind:'SPENDING',date:d('2026-01-20'),amount:'1500'},{kind:'VALUATION_GAIN',date:d('2026-01-20'),amount:'-200'},{kind:'INCOME',date:d('2026-02-01'),amount:'99999'}];
    const r=buildAuditReport(input({events}));expect(r.summary.declaredSpending).toBe(1500);expect(r.summary.impliedSpending).toBe(1800);expect(r.summary.grossEarnings).toBe(10000);
  });
  it('asks for review of negative implied spending and changed explanations', () => {
    const p=input().profile;p.reportedCash='20000';
    const first=buildAuditReport(input({profile:p}));expect(first.questions.some(q=>q.key==='negative-spending')).toBe(true);
    const q=first.questions.find(q=>q.key==='salary-gap')!;
    const matched=buildAuditReport(input({answers:[{key:q.key,context:q.context,answer:'Waiting for bank statement'}]}));expect(matched.questions.find(x=>x.key===q.key)?.answer).toContain('Waiting');
    const changed=buildAuditReport(input({answers:[{key:q.key,context:'old',answer:'Old answer'}]}));expect(changed.questions.find(x=>x.key===q.key)?.previousAnswer).toBe('Old answer');
  });
  it('requires independently reported balances to match the audit cutoff date', () => {
    const p=input().profile;p.reportedOn=d('2026-01-30');
    expect(buildAuditReport(input({profile:p})).summary.impliedSpending).toBeNull();
  });
  it('does not add foreign-currency transactions into INR income/spending', () => {
    const report=buildAuditReport(input({transactions:[tx({currency:'USD',auditLabel:{category:'EXPENSE'}})]}));
    expect(report.summary.confirmedStatementSpending).toBe(0);expect(report.questions.some(q=>q.key==='currency')).toBe(true);
  });
  it('uses the same opening-balance/posted-ledger rules as the main tracker', () => {
    const account={id:1,isActive:true,openingBalance:new Prisma.Decimal('1000'),product:{type:'SAVINGS'},emis:[]};
    const report=buildAuditReport(input({accounts:[account],transactions:[tx({amount:new Prisma.Decimal('100')})]}));
    expect(report.summary.trackedCash).toBe(900);
  });
  it('validates calendar dates, deductions and safe document file types/paths', () => {
    expect(()=>auditDate('2026-02-30')).toThrow();expect(()=>salaryValues({gross:'100',tax:'101'})).toThrow();
    expect(auditFileType(Buffer.from('%PDF-1.4\n'))).toMatchObject({extension:'.pdf'});
    expect(()=>auditFileType(Buffer.from('<script>bad</script>'))).toThrow();expect(()=>auditFilePath('../../.env')).toThrow();
  });
  it('adds manually entered PF interest to projected PF and wealth resources', () => {
    const r=buildAuditReport(input({events:[{kind:'PF_INTEREST',date:d('2026-01-10'),amount:'100'}]}));
    expect(r.summary.pfEstimate).toBe(1100);expect(r.summary.impliedSpending).toBe(2100);
  });
  it('flags overlapping salary schedules so a pay rise is not silently counted twice', () => {
    const r=buildAuditReport(input({jobs:[job(),job({id:2,employer:'Second schedule'})]}));
    expect(r.questions.some(q=>q.key==='overlap-1-2')).toBe(true);
  });

});
