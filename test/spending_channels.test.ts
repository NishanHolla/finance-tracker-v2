import {describe,it,expect} from 'vitest';
import {resolveSpendingChannel} from '../lib/channels/resolve';
import {buildInsights} from '../lib/services/insights';
const base={direction:'DEBIT',amount:100,notes:'UPI merchant',effectiveTag:{category:'EXPENSE'}};
describe('Spending channel resolution',()=>{
 it.each([['UPI/merchant/123','UPI'],['VPA payment','UPI'],['POS 456 supermarket','DEBIT_CARD'],['ECOM merchant','DEBIT_CARD'],['NEFT beneficiary','BANK_TRANSFER'],['IMPS payment','BANK_TRANSFER'],['NACH debit insurance','BANK_TRANSFER'],['ATM cash withdrawal','CASH'],['Known merchant only','UNMARKED'],['UPI credit card bill payment','CREDIT_CARD_BILL']])('detects %s as %s',(notes,channel)=>expect(resolveSpendingChannel({...base,notes}).channel).toBe(channel));
 it('gives manual correction priority, including explicitly unmarked',()=>{
  expect(resolveSpendingChannel({...base,paymentChannelOverride:'UNMARKED'}).channel).toBe('UNMARKED');
  expect(resolveSpendingChannel({...base,paymentChannelOverride:null}).channel).toBe('UPI');
 });
 it('counts classified card bills once rather than also treating them as UPI',()=>expect(resolveSpendingChannel({...base,effectiveTag:{category:'CARD_PAYMENT'}}).channel).toBe('CREDIT_CARD_BILL'));
 it('uses linked debit instruments, but preserves explicit UPI narration evidence',()=>{
  expect(resolveSpendingChannel({...base,notes:'Merchant',paymentInstrument:{kind:'DEBIT_CARD'}}).channel).toBe('DEBIT_CARD');
  expect(resolveSpendingChannel({...base,paymentInstrument:{kind:'DEBIT_CARD'}}).channel).toBe('UPI');
 });
 it('reconciles all channels to net spending while excluding investments and transfers',()=>{
  const account={id:1,nickname:'Bank',openingBalance:0};
  const row=(id:number,category:string,notes:string,direction='DEBIT',extra:any={})=>({id,accountId:1,account,timestamp:new Date('2026-01-05'),amount:100,direction,effectiveTag:{category},notes,...extra});
  const report=buildInsights([account],[row(1,'EXPENSE','UPI merchant'),row(2,'REFUND','UPI refund','CREDIT'),row(3,'CARD_PAYMENT','UPI bill'),row(4,'INVESTMENT','NEFT fund'),row(5,'TRANSFER','IMPS own','DEBIT',{transferGroup:'own'}),row(6,'EXPENSE','POS purchase'),row(7,'EXPENSE','ATM cash withdrawal'),row(8,'EXPENSE','Unclear')],'2026-01-01','2026-01-31');
  expect(report.distributions.spendingByChannel.reduce((sum,c)=>sum+c.value,0)).toBe(report.summary.spend);
  expect(report.distributions.spendingByChannel.find(c=>c.id==='UPI')?.value).toBe(0);
  expect(report.distributions.spendingByChannel.find(c=>c.id==='CREDIT_CARD_BILL')?.value).toBe(100);
 });
});
