import {describe,it,expect} from 'vitest';
import {buildCardInsights} from '../lib/services/card-insights';
import {proposeCardPayments} from '../lib/services/card-payment-matching';
import {isCardRepayment} from '../lib/services/card-breakdown';
import {statementPeriodFromText} from '../lib/parsers/credit-card-dates';
const accounts=[{id:1,nickname:'Test card',product:{name:'Test',bank:{name:'Test Bank'}}},{id:2,nickname:'Other card',product:{name:'Other',bank:{name:'Other Bank'}}}];
const line=(id:number,description:string,amount:number,direction='DEBIT',tag:any=null)=>({id,fingerprint:'test:'+id,description,amount,direction,timestamp:new Date('2026-01-15'),hasTagOverride:Boolean(tag),tag});
const spending={id:1,name:'Dining',kind:'SPENDING'};
const report=(id:string,accountId:number,periodEnd:string,lines:any[])=>({id,accountId,periodEnd,lines,payments:[]});
const bank=(id:number,amount:number,notes='UPI/CRED Club/payment',timestamp='2026-02-05')=>({id,amount,notes,timestamp,accountId:3,source:'BANK_STATEMENT',status:'POSTED',direction:'DEBIT',effectiveTag:{category:'UNCLASSIFIED'}});
describe('separate card insights',()=>{
 it('shows unlinked purchases, classified refunds, repayments and rewards without inventing bank income',()=>{
  const reports=[report('one',1,'2026-01-31',[
   line(1,'Restaurant',1000,'DEBIT',spending),line(2,'Restaurant refund',100,'CREDIT',spending),
   line(3,'PAYMENT RECEIVED',800,'CREDIT'),line(4,'Cashback',30,'CREDIT',{id:2,name:'Cashback and rewards',kind:'INCOME'}),
   line(5,'Unknown credit',20,'CREDIT'),
  ])];
  const data=buildCardInsights(accounts,reports,[],'2026-01-01','2026-01-31');
  expect(data.summary).toMatchObject({income:0,savings:0,investment:0,spend:900});
  expect(data.cardSummary).toMatchObject({charges:1000,refunds:100,repayments:800,rewards:30,unreviewedCredits:20});
  expect(data.categories.reduce((sum,c)=>sum+c.value,0)).toBe(900);
  expect(data.cardSummary.byCard[0]).toMatchObject({net:900,linkedStatements:0});
 });
 it('keeps unclassified card charges in the unmarked spending totals and drill-down',()=>{
  const data=buildCardInsights(accounts,[report('one',1,'2026-01-31',[line(1,'Unknown merchant',100)])],[],'2026-01-01','2026-01-31');
  expect(data.summary).toMatchObject({spend:100,unmarked:100,marked:0});
  expect(data.rows[0].isUnmarkedSpending).toBe(true);
 });
 it('deduplicates overlapping reports for one card and preserves identical entries on another card',()=>{
  const rows=[line(1,'Merchant',100)];
  const data=buildCardInsights(accounts,[report('one',1,'2026-01-31',rows),report('overlap',1,'2026-01-31',rows),report('two',2,'2026-01-31',[{...rows[0],id:2}])],[],'2026-01-01','2026-01-31');
  expect(data.summary.spend).toBe(200);expect(data.cardSummary.duplicateRowsExcluded).toBe(1);
 });
 it('recognises issuer payment descriptions without calling merchant credits repayments',()=>{
  for(const text of ['CREDIT CARD PAYMENTNet Banking','IFT/123/050226/1111','PYMNT RCV BBPS','BBPS PMT BBPS-fixture','Payment','NEFTO000000000HDFCH123456789'])expect(isCardRepayment(text)).toBe(true);
  for(const text of ['Swiggy','AMAZON REFUND','CASHBACK CREDIT','Payment gateway merchant refund'])expect(isCardRepayment(text)).toBe(false);
 });
 it('reads printed periods whose year appears only at the end, including year boundaries',()=>{
  expect(statementPeriodFromText('Statement (19 Jan - 18 Feb 2026)')).toEqual({from:'2026-01-19',to:'2026-02-18'});
  expect(statementPeriodFromText('Statement (19 Dec - 18 Jan 2026)')).toEqual({from:'2025-12-19',to:'2026-01-18'});
 });
});
describe('bank payment to card billing period matching',()=>{
 const previous=report('january',1,'2026-01-31',[line(1,'Merchant',1000)]);
 const receipt=report('february',1,'2026-02-28',[{...line(2,'Credit Card Payment Received',1000,'CREDIT'),timestamp:new Date('2026-02-05')}]);
 it('uses the preceding statement rather than the statement that records the repayment',()=>{
  const result=proposeCardPayments(accounts,[previous,receipt],[bank(10,1000)]);
  expect(result.proposals).toHaveLength(1);expect(result.proposals[0]).toMatchObject({statementId:'january',transactionId:10});
 });
 it('leaves missing statements, wrong amounts and conflicting card identities unresolved',()=>{
  expect(proposeCardPayments(accounts,[receipt],[bank(10,1000)]).proposals).toHaveLength(0);
  expect(proposeCardPayments(accounts,[{...previous,periodEnd:'2025-12-01'},receipt],[bank(10,1000)]).proposals).toHaveLength(0);
  expect(proposeCardPayments(accounts,[previous,receipt],[bank(10,999)]).proposals).toHaveLength(0);
  expect(proposeCardPayments(accounts,[previous,receipt],[{...bank(10,1000),paymentInstrument:{kind:'CREDIT_CARD',accountId:2}}]).proposals).toHaveLength(0);
 });
 it('does not choose between equal competing bank debits or receipts from different cards',()=>{
  expect(proposeCardPayments(accounts,[previous,receipt],[bank(10,1000),bank(11,1000)]).proposals).toHaveLength(0);
  expect(proposeCardPayments(accounts,[previous,receipt,{...receipt,id:'other',accountId:2}],[bank(10,1000)]).proposals).toHaveLength(0);
 });
 it('flags possible bill payments stored with the wrong bank direction without linking them',()=>{
  const result=proposeCardPayments(accounts,[previous,receipt],[{...bank(10,1000,'UPI:PAY:123456789012/ccbillpay/Bank'),direction:'CREDIT'}]);
  expect(result.proposals).toHaveLength(0);expect(result.pending[0].reason).toContain('stored as a credit');
 });
 it('preserves explicit classifications and requires bill evidence for an amount/date match',()=>{
  expect(proposeCardPayments(accounts,[previous,receipt],[{...bank(10,1000),effectiveTag:{category:'EXPENSE',hasTagOverride:true}}]).proposals).toHaveLength(0);
  expect(proposeCardPayments(accounts,[previous,receipt],[bank(10,1000,'Payment to a person')]).proposals).toHaveLength(0);
 });
 it('uses a verified payment IFSC to identify the matching card when receipts compete',()=>{
  const cards=[
   {id:1,nickname:'SBI card',product:{name:'Credit Card',bank:{name:'State Bank of India'}}},
   {id:2,nickname:'Axis card',product:{name:'Credit Card',bank:{name:'Axis Bank'}}},
  ];
  const reports=[
   report('sbi-previous',1,'2026-01-31',[line(11,'Purchase',1000)]),
   report('axis-previous',2,'2026-01-31',[line(21,'Purchase',1000)]),
   report('sbi-receipt',1,'2026-02-28',[{...line(12,'Credit Card Payment Received',1000,'CREDIT'),timestamp:new Date('2026-02-05')}]),
   report('axis-receipt',2,'2026-02-28',[{...line(22,'Credit Card Payment Received',1000,'CREDIT'),timestamp:new Date('2026-02-05')}]),
  ];
  const result=proposeCardPayments(cards,reports,[bank(10,1000,'NEFT/SBIN00CARDS/1234567890123456')]);
  expect(result.proposals).toHaveLength(1);
  expect(result.proposals[0]).toMatchObject({cardAccountId:1,statementId:'sbi-previous'});
 });
});
