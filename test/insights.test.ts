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
