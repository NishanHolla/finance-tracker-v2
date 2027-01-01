import {describe,it,expect} from 'vitest';
import {resolveSpendingChannel} from '../lib/channels/resolve';
import {buildInsights} from '../lib/services/insights';
const base={direction:'DEBIT',amount:100,notes:'UPI merchant',effectiveTag:{category:'EXPENSE'}};
describe('Spending channel resolution',()=>{
 it.each([['UPI/merchant/123','UPI'],['VPA payment','UPI'],['POS 456 supermarket','DEBIT_CARD'],['ECOM merchant','DEBIT_CARD'],['NEFT beneficiary','BANK_TRANSFER'],['IMPS payment','BANK_TRANSFER'],['NACH debit insurance','BANK_TRANSFER'],['ATM cash withdrawal','CASH'],['Known merchant only','UNMARKED'],['UPI credit card bill payment','UPI']])('detects %s as %s',(notes,channel)=>expect(resolveSpendingChannel({...base,notes}).channel).toBe(channel));
 it('gives manual correction priority, including explicitly unmarked',()=>{
  expect(resolveSpendingChannel({...base,paymentChannelOverride:'UNMARKED'}).channel).toBe('UNMARKED');
  expect(resolveSpendingChannel({...base,paymentChannelOverride:null}).channel).toBe('UPI');
 });
 it('detects the payment rail independently of the card-bill classification',()=>{
  expect(resolveSpendingChannel({...base,notes:'UPI card bill payment',effectiveTag:{category:'CARD_PAYMENT'}}).channel).toBe('UPI');
  expect(resolveSpendingChannel({...base,notes:'NEFT credit card payment',effectiveTag:{category:'CARD_PAYMENT'}}).channel).toBe('BANK_TRANSFER');
  expect(resolveSpendingChannel({...base,notes:'Credit-card bill payment',effectiveTag:{category:'CARD_PAYMENT'}}).channel).toBe('UNMARKED');
 });
 it('ignores retired card-bill channel overrides and rules',()=>{
  expect(resolveSpendingChannel({...base,notes:'UPI credit card bill payment',paymentChannelOverride:'CREDIT_CARD_BILL'}).channel).toBe('UPI');
  expect(resolveSpendingChannel({...base,notes:'UPI credit card bill payment'},[rule(1,'credit card','CREDIT_CARD_BILL')]).channel).toBe('UPI');
 });
 it('uses linked debit instruments, but preserves explicit UPI narration evidence',()=>{
  expect(resolveSpendingChannel({...base,notes:'Merchant',paymentInstrument:{kind:'DEBIT_CARD'}}).channel).toBe('DEBIT_CARD');
  expect(resolveSpendingChannel({...base,paymentInstrument:{kind:'DEBIT_CARD'}}).channel).toBe('UPI');
 });
 it('reconciles all channels to net spending while excluding investments and transfers',()=>{
  const account={id:1,nickname:'Bank',openingBalance:0};
  const row=(id:number,category:string,notes:string,direction='DEBIT',extra:any={})=>({id,accountId:1,account,timestamp:new Date('2026-01-05'),amount:100,direction,effectiveTag:{category},notes,...extra});
  const report=buildInsights([account],[row(1,'EXPENSE','UPI merchant'),row(2,'REFUND','UPI refund','CREDIT'),row(3,'CARD_PAYMENT','UPI bill'),row(4,'INVESTMENT','NEFT fund'),row(5,'TRANSFER','IMPS own','DEBIT',{transferGroup:'own'}),row(6,'EXPENSE','POS purchase'),row(7,'EXPENSE','ATM cash withdrawal'),row(8,'EXPENSE','Unclear')],'2026-01-01','2026-01-31');
  expect(report.distributions.spendingByChannel.reduce((sum,c)=>sum+c.value,0)).toBe(report.summary.spend);
  expect(report.distributions.spendingByChannel.find(c=>c.id==='UPI')?.value).toBe(100);
  expect(report.distributions.spendingByChannel.some(c=>c.id==='CREDIT_CARD_BILL')).toBe(false);
 });
});

const rule=(id:number,phrase:string,channel:string,direction='BOTH',extra:any={})=>({id,phrase,normalizedPhrase:phrase.toLowerCase().replace(/\s+/g,' ').trim(),channel,direction,enabled:true,updatedAt:new Date('2026-01-01'),...extra});
describe('Saved channel narration rules',()=>{
 it('matches case-insensitive phrases and repeated spaces for historical and future rows',()=>{
  const rules=[rule(1,'Paper Lantern','CASH')];
  for(const notes of ['UPI / PAPER   LANTERN / 2025','NEFT paper lantern / 2027'])expect(resolveSpendingChannel({...base,notes},rules).channel).toBe('CASH');
 });
 it('keeps individual corrections ahead of rules, including explicit unmarked',()=>{
  const rules=[rule(1,'merchant','CASH')];
  expect(resolveSpendingChannel({...base,paymentChannelOverride:'UNMARKED'},rules).channel).toBe('UNMARKED');
  expect(resolveSpendingChannel({...base,paymentChannelOverride:null},rules).channelSource).toBe('RULE');
 });
 it('uses longest phrase, then direction-specific and newest rules',()=>{
  expect(resolveSpendingChannel(base,[rule(1,'merchant','CASH'),rule(2,'upi merchant','BANK_TRANSFER')]).channel).toBe('BANK_TRANSFER');
  expect(resolveSpendingChannel(base,[rule(1,'merchant','CASH'),rule(2,'merchant','BANK_TRANSFER','DEBIT')]).channel).toBe('BANK_TRANSFER');
  expect(resolveSpendingChannel(base,[rule(1,'merchant','CASH'),rule(2,'merchant','BANK_TRANSFER','BOTH',{updatedAt:new Date('2026-02-01')})]).channel).toBe('BANK_TRANSFER');
 });
 it('preserves own-account transfers and income credits from rule application',()=>{
  const rules=[rule(1,'merchant','CASH')];
  expect(resolveSpendingChannel({...base,transferGroup:'own'},rules).channelSource).not.toBe('RULE');
  expect(resolveSpendingChannel({...base,direction:'CREDIT',effectiveTag:{category:'INCOME'}},rules).channelSource).not.toBe('RULE');
  expect(resolveSpendingChannel({...base,direction:'CREDIT',effectiveTag:{category:'REFUND'}},rules).channelSource).toBe('RULE');
 });
 it('falls back to narration detection when a rule is disabled or direction mismatches',()=>{
  expect(resolveSpendingChannel(base,[rule(1,'merchant','CASH','BOTH',{enabled:false})]).channel).toBe('UPI');
  expect(resolveSpendingChannel(base,[rule(1,'merchant','CASH','CREDIT')]).channel).toBe('UPI');
 });
});
