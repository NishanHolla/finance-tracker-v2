import {describe,it,expect} from 'vitest';
import {buildInsights} from '../lib/services/insights';
const accounts=[{id:1,nickname:'Daily',maskedNumber:'1234',openingBalance:1000,openedOn:new Date('2025-01-01')}];
function txn(id:number,date:string,amount:number,category:string,direction='DEBIT',extra:any={}){return {id,accountId:1,account:accounts[0],timestamp:new Date(date),amount,direction,notes:'Test',effectiveTag:{category},...extra};}
describe('Insights calculation boundaries',()=>{
 it('withholds growth percentages when statement completeness is unknown',()=>{
  const report=buildInsights(accounts,[txn(1,'2025-12-01',100,'EXPENSE'),txn(2,'2026-01-01',500,'EXPENSE')],'2026-01-01','2026-01-31');
  expect(report.patterns.some(p=>/rose|fell/.test(p.title))).toBe(false);
  expect(report.patterns[0].detail).toContain('Percentage change is withheld');
 });
 it('keeps zero-income savings rates undefined and includes investments once in the allocation rate',()=>{
  const report=buildInsights(accounts,[txn(1,'2026-01-01',1000,'INCOME','CREDIT'),txn(2,'2026-01-02',100,'SAVINGS'),txn(3,'2026-01-03',200,'INVESTMENT'),txn(4,'2026-02-01',50,'SAVINGS')],'2026-01-01','2026-02-28');
  expect(report.months[0].savingsRate).toBe(30);expect(report.months[1].savingsRate).toBeNull();
  expect(report.accountDaily[0].values.at(-1)).toBe(report.daily.at(-1)?.balance);
 });
 it('flags spending above identified income for funding reconciliation',()=>{
  const report=buildInsights(accounts,[txn(1,'2026-01-01',500,'EXPENSE'),txn(2,'2026-01-02',300,'INCOME','CREDIT')],'2026-01-01','2026-01-31');
  expect(report.summary).toMatchObject({income:300,spend:500,fundingGap:200,requiresFundingReconciliation:true});
 });
 it('does not flag when identified income covers recorded spending',()=>{
  const report=buildInsights(accounts,[txn(1,'2026-01-01',300,'EXPENSE'),txn(2,'2026-01-02',500,'INCOME','CREDIT')],'2026-01-01','2026-01-31');
  expect(report.summary).toMatchObject({fundingGap:0,requiresFundingReconciliation:false});
 });
 it('reconciles monthly card payments and preserves unassigned attribution',()=>{
  const report=buildInsights(accounts,[txn(1,'2026-01-02',300,'CARD_PAYMENT','DEBIT',{paymentInstrumentId:8,paymentInstrument:{id:8,name:'Card',lastFour:'1111',kind:'CREDIT_CARD'}}),txn(2,'2026-01-03',100,'CARD_PAYMENT')],'2026-01-01','2026-01-31');
  expect(report.billCards.reduce((sum,c)=>sum+Number(c.months[0]),0)).toBe(report.summary.card);
  expect(report.distributions.billsByCard.find(c=>c.id==='unassigned')?.value).toBe(100);
  expect(report.distributions.accountCount[0].name).toBe('Daily · 1234');
 });
 it('keeps refunds negative and spending category totals equal net spending',()=>{
  const report=buildInsights(accounts,[txn(1,'2026-01-02',500,'EXPENSE','DEBIT',{effectiveTag:{category:'EXPENSE',spendingCategory:'Food'}}),txn(2,'2026-01-03',650,'REFUND','CREDIT',{effectiveTag:{category:'REFUND',spendingCategory:'Food'}})],'2026-01-01','2026-01-31');
  expect(report.summary.spend).toBe(-150);expect(report.categories.reduce((sum,c)=>sum+c.value,0)).toBe(-150);
 });
});

describe('credit-card statement reconciliation coverage',()=>{
 it('weights coverage by payment amount rather than averaging bill percentages',()=>{
  const report=buildInsights(accounts,[txn(1,'2026-01-02',100,'CARD_PAYMENT','DEBIT',{cardBreakdown:{covered:100,unitemised:0}}),txn(2,'2026-01-03',900,'CARD_PAYMENT')],'2026-01-01','2026-01-31');
  expect(report.cardReconciliation).toMatchObject({total:1000,reconciled:100,unreconciled:900,percentage:10,billCount:2,fullyReconciledBills:1,partiallyReconciledBills:0,unreconciledBills:1});
  expect(report.summary.spend).toBe(1000);
 });
 it('counts partial statements, review warnings and bills without links',()=>{
  const report=buildInsights(accounts,[txn(1,'2026-01-02',10000,'CARD_PAYMENT','DEBIT',{cardBreakdown:{covered:7000,unitemised:3000,scaled:false,unreviewedCredits:1}}),txn(2,'2026-01-03',5000,'CARD_PAYMENT')],'2026-01-01','2026-01-31');
  expect(report.cardReconciliation).toMatchObject({total:15000,reconciled:7000,unreconciled:8000,percentage:46.67,partiallyReconciledBills:1,unreconciledBills:1,reviewNeededBills:1});
 });
 it('does not show a reconciliation percentage when there are no eligible card bills',()=>{
  const report=buildInsights(accounts,[txn(1,'2026-01-02',300,'EXPENSE')],'2026-01-01','2026-01-31');
  expect(report.cardReconciliation).toMatchObject({total:0,reconciled:0,unreconciled:0,percentage:null,billCount:0});
 });
 it('uses only selected-period card bills and caps attributed coverage at the bank payment',()=>{
  const report=buildInsights(accounts,[txn(1,'2025-12-02',1000,'CARD_PAYMENT'),txn(2,'2026-01-02',100,'CARD_PAYMENT','DEBIT',{cardBreakdown:{covered:200,unitemised:0,scaled:true}}),txn(3,'2026-01-03',1000,'EXPENSE','DEBIT',{cardBreakdown:{covered:1000}})],'2026-01-01','2026-01-31');
  expect(report.cardReconciliation).toMatchObject({total:100,reconciled:100,unreconciled:0,percentage:100,fullyReconciledBills:1,reviewNeededBills:1});
 });
});
