import {describe,it,expect} from 'vitest';
import {normalizeNarration} from '../lib/tags/constants';
import {applyResolvedTags,cashSpending,orderedRules,resolveTag} from '../lib/tags/resolve';
import {buildInsights} from '../lib/services/insights';
const tag=(id:number,name:string,kind='SPENDING')=>({id,name,kind,color:'#6366f1'});
const rule=(id:number,phrase:string,t:any,changes:any={})=>({id,phrase,normalizedPhrase:normalizeNarration(phrase),tagId:t.id,tag:t,direction:'BOTH',enabled:true,updatedAt:new Date('2026-01-01'),...changes});
const row=(changes:any={})=>({id:1,accountId:1,direction:'DEBIT',amount:'100',currency:'INR',status:'POSTED',source:'BANK_STATEMENT',timestamp:new Date('2026-01-10'),notes:'UPI Example Technology monthly payment',tagSelection:null,account:{nickname:'Example account',product:{name:'Savings'}},...changes});
describe('financial tag resolution and cash spending',()=>{
 it('matches literal contains phrases ignoring case and repeated spaces',()=>{
  const r=rule(1,'Example Technology',tag(1,'Salary','INCOME'),{direction:'CREDIT'});
  expect(resolveTag(row({direction:'CREDIT',notes:'NEFT EXAMPLE    TECHNOLOGY salary reference 123'}),orderedRules([r])).tagId).toBe(1);
  expect(resolveTag(row({direction:'DEBIT'}),orderedRules([r])).tagId).toBeNull();
  expect(normalizeNarration('  Example\t\n Technology ')).toBe('example technology');
 });
 it('uses the longest phrase, then direction specificity, rather than first-created order',()=>{
  const broad=rule(1,'Example',tag(1,'Shopping'));
  const specific=rule(2,'Example Technology',tag(2,'Stocks','INVESTMENT'));
  const debit=rule(3,'Example Technology',tag(3,'Gold','INVESTMENT'),{direction:'DEBIT'});
  expect(resolveTag(row(),orderedRules([broad,specific,debit])).tagId).toBe(3);
 });
 it('ignores disabled rules and treats punctuation literally rather than as regular expressions',()=>{
  expect(resolveTag(row(),orderedRules([rule(1,'Example.*Technology',tag(1,'Stocks','INVESTMENT'))])).tagId).toBeNull();
  expect(resolveTag(row(),orderedRules([rule(1,'Example Technology',tag(1,'Stocks','INVESTMENT'),{enabled:false})])).tagId).toBeNull();
 });
 it('preserves transaction-specific choices and explicit unmarked exceptions',()=>{
  const rules=orderedRules([rule(1,'Example',tag(1,'Stocks','INVESTMENT'))]);
  const selected=resolveTag(row({tagSelection:{tagId:2,tag:tag(2,'Gym')}}),rules);
  expect(selected.tagId).toBe(2);expect(selected.tagSource).toBe('TRANSACTION');
  const exception=resolveTag(row({tagSelection:{tagId:null,tag:null}}),rules);
  expect(exception.tagId).toBeNull();expect(exception.isUnmarkedSpending).toBe(true);
  expect(exception.tagSource).toBe('UNMARKED_EXCEPTION');
 });
 it('re-evaluates future rows and historical rows after rule edits without changing bank data',()=>{
  const original=row();const a=applyResolvedTags([original],[rule(1,'Example',tag(1,'Dining'))]);
  const b=applyResolvedTags([original],[rule(1,'Example',tag(2,'Stocks','INVESTMENT'))]);
  expect(a[0].effectiveTag.tagName).toBe('Dining');expect(b[0].effectiveTag.tagName).toBe('Stocks');
  expect(original.amount).toBe('100');expect(original.notes).toBe('UPI Example Technology monthly payment');
  expect(applyResolvedTags([row({timestamp:new Date('2027-01-10')})],[rule(1,'Example',tag(1,'Dining'))])[0].effectiveTag.tagId).toBe(1);
 });
 it('counts unmarked debits as spending and unknown credits as neither spending nor income',()=>{
  expect(cashSpending(applyResolvedTags([row()],[])[0])).toBe(100);
  const incoming=applyResolvedTags([row({direction:'CREDIT'})],[])[0];expect(cashSpending(incoming)).toBe(0);expect(incoming.effectiveTag.category).toBe('UNCLASSIFIED');
 });
 it('excludes savings, investments and own-account transfers from cash spending',()=>{
  for(const kind of ['SAVINGS','INVESTMENT'])expect(cashSpending(applyResolvedTags([row({tagSelection:{tagId:1,tag:tag(1,kind,kind)}})],[])[0])).toBe(0);
  const transfer=applyResolvedTags([row({transferGroup:'owned-pair',tagSelection:{tagId:1,tag:tag(1,'Shopping')}})],[])[0];
  expect(transfer.effectiveTag.category).toBe('TRANSFER');expect(cashSpending(transfer)).toBe(0);
 });
 it('counts card bills, taxes and repayments once, and a tagged spending credit as a refund',()=>{
  for(const kind of ['TAX','CARD_PAYMENT','LOAN_PRINCIPAL'])expect(cashSpending(applyResolvedTags([row({tagSelection:{tagId:1,tag:tag(1,kind,kind)}})],[])[0])).toBe(100);
  const refund=applyResolvedTags([row({direction:'CREDIT',tagSelection:{tagId:1,tag:tag(1,'Dining')}})],[])[0];expect(cashSpending(refund)).toBe(-100);
 });
 it('preserves legacy classifications as fallback but lets saved rules replace that fallback',()=>{
  const earlier=row({auditLabel:{category:'EXPENSE',spendingCategory:'Groceries'}});
  expect(resolveTag(earlier,[]).spendingCategory).toBe('Groceries');
  expect(resolveTag(earlier,orderedRules([rule(1,'Example',tag(1,'Stocks','INVESTMENT'))])).category).toBe('INVESTMENT');
 });
 it('classifies only verified card-payment IFSCs on eligible debits',()=>{
  for(const ifsc of ['SBIN00CARDS','AUBL0CCARDS','UTIB0000400','HSBC0400002']){
   const result=resolveTag(row({notes:`NEFT/${ifsc}/CARD PAYMENT`}),[]);
   expect(result).toMatchObject({category:'CARD_PAYMENT',tagName:'Card bills',spendingCategory:'Card bills',tagSource:'IFSC',isUnmarkedSpending:false});
  }
  for(const ifsc of ['CSBK0000001','UTKS0000001']){
   expect(resolveTag(row({notes:`NEFT/${ifsc}/TRANSFER`}),[]).category).toBe('UNCLASSIFIED');
  }
  expect(resolveTag(row({direction:'CREDIT',notes:'NEFT/SBIN00CARDS'}),[]).category).toBe('UNCLASSIFIED');
  expect(resolveTag(row({notes:'NEFT/SBIN00CARDS',transferGroup:'own'}),[]).category).toBe('TRANSFER');
  expect(resolveTag(row({notes:'NEFT/SBIN00CARDS/HSBC0400002'}),[]).category).toBe('UNCLASSIFIED');
 });
 it('classifies explicit card-bill narrations such as CheQ without treating ordinary card mentions as bills',()=>{
  expect(resolveTag(row({notes:'UPI:PAY:237901153331/CheQ Credit Card R/HDFC BANK'}),[])).toMatchObject({category:'CARD_PAYMENT',tagName:'Card bills',tagSource:'CARD_NARRATION'});
  expect(resolveTag(row({notes:'Credit card swipe at HDFC Bank'}),[]).category).toBe('UNCLASSIFIED');
  expect(resolveTag(row({notes:'NEFT/CREDIT CARD PAYMENT/123456789012'}),[]).category).toBe('CARD_PAYMENT');
 });
 it('keeps individual choices, narration rules and legacy classifications ahead of IFSC inference',()=>{
  const notes='NEFT/SBIN00CARDS';
  expect(resolveTag(row({notes,tagSelection:{tagId:1,tag:tag(1,'Groceries')}}),[]).category).toBe('EXPENSE');
  expect(resolveTag(row({notes,tagSelection:{tagId:null,tag:null}}),[]).category).toBe('UNCLASSIFIED');
  expect(resolveTag(row({notes,auditLabel:{category:'EXPENSE'}}),[]).category).toBe('EXPENSE');
  expect(resolveTag(row({notes}),orderedRules([rule(1,'NEFT',tag(1,'Dining'))])).category).toBe('EXPENSE');
 });
 it('splits chart spending into marked and unmarked without adding card/tax subtypes twice',()=>{
  const raw=[row(),row({id:2,amount:'40',tagSelection:{tagId:1,tag:tag(1,'Card bills','CARD_PAYMENT')}}),row({id:3,amount:'20',tagSelection:{tagId:2,tag:tag(2,'Gold','INVESTMENT')}}),row({id:4,direction:'CREDIT',amount:'10',tagSelection:{tagId:3,tag:tag(3,'Dining')}})];
  const report=buildInsights([{id:1,openingBalance:'1000',openedOn:new Date('2026-01-01')}],applyResolvedTags(raw,[]),'2026-01-01','2026-01-31');
  expect(report.summary.spend).toBe(130);expect(report.summary.unmarked).toBe(100);expect(report.summary.marked).toBe(30);expect(report.summary.card).toBe(40);expect(report.summary.investment).toBe(20);
  expect(report.categories.find(c=>c.name==='Unmarked spending')?.value).toBe(100);
 });
});
