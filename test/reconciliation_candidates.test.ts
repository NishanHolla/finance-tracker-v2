import {describe,it,expect} from 'vitest';
import {reconciliationCandidates} from '../lib/services/reconciliation-candidates';
import {applyResolvedTags} from '../lib/tags/resolve';
const account=(id:number,type='SAVINGS',bankId=1)=>({id,userId:1,nickname:'Account '+id,product:{type,bankId,bank:{name:'IDFC'}}});
const bank=(id:number,direction:string,accountId:number,notes:string,extra:any={})=>({id,accountId,account:account(accountId),direction,notes,amount:500,currency:'INR',timestamp:'2026-01-15',source:'BANK_STATEMENT',status:'POSTED',...extra});
const receipt=(id:number,description='PAYMENT RECEIVED',extra:any={})=>({id,accountId:3,account:account(3,'CREDIT_CARD'),statementId:'report',fingerprint:'receipt:'+id,direction:'CREDIT',description,amount:500,timestamp:'2026-01-15',effectiveTag:{category:'TRANSFER'},...extra});
const candidates=(rows:any[],cards:any[]=[])=>reconciliationCandidates(applyResolvedTags(rows,[]),cards,[account(1),account(2),account(3,'CREDIT_CARD')]);
describe('reconciliation evidence and ambiguity',()=>{
 it('automatically pairs Union and DCB reference forms',()=>expect(candidates([bank(1,'DEBIT',1,'UPIAR/123456789012/DR/HOLDER'),bank(2,'CREDIT',2,'UPI:REC:123456789012/HOLDER')])).toMatchObject([{type:'SELF_TRANSFER',automatic:true}]));
 it('recognises IMPS REC/PAY references instead of prompting on proven own transfers',()=>expect(candidates([bank(1,'DEBIT',1,'IMPS-123456789012-HOLDER-DCBL'),bank(2,'CREDIT',2,'IMPS:REC:123456789012/Holder/HDFC')])).toMatchObject([{type:'SELF_TRANSFER',automatic:true}]));
 it('asks for same-day amount-only pairs and does not ask for weak nearby-date matches',()=>{
  expect(candidates([bank(1,'DEBIT',1,'Unknown sender'),bank(2,'CREDIT',2,'Unknown recipient')])).toMatchObject([{automatic:false}]);
  expect(candidates([bank(1,'DEBIT',1,'Unknown sender'),bank(2,'CREDIT',2,'Unknown recipient',{timestamp:'2026-01-16'})])).toHaveLength(0);
 });
 it('does not disturb salary, merchant defaults or explicit unmarked exceptions',()=>{
  expect(candidates([bank(1,'DEBIT',1,'Swiggy'),bank(2,'CREDIT',2,'Salary')])).toHaveLength(0);
  expect(candidates([bank(1,'DEBIT',1,'UPI/123456789012',{tagSelection:{tag:null}}),bank(2,'CREDIT',2,'UPI/123456789012')])).toHaveLength(0);
 });
 it('prefers a unique reference over an unrelated equal-amount candidate',()=>{
  const result=candidates([bank(1,'DEBIT',1,'UPI/123456789012'),bank(2,'CREDIT',2,'UPI/123456789012'),bank(3,'CREDIT',2,'Unrelated')]);
  expect(result.find(c=>c.rightId===2)?.automatic).toBe(true);expect(result.find(c=>c.rightId===3)?.automatic).toBe(false);
 });
 it('does not automatically match two receipts against one debit or reuse one receipt',()=>{
  expect(candidates([bank(1,'DEBIT',1,'IFT-OPT/IFT/999999999999/111')],[receipt(1,'IFT/999999999999/111'),receipt(2,'IFT/999999999999/222')]).every(c=>!c.automatic)).toBe(true);
  expect(candidates([bank(1,'DEBIT',1,'IFT-OPT/IFT/999999999999/111'),bank(2,'DEBIT',2,'IFT-OPT/IFT/999999999999/111')],[receipt(1,'IFT/999999999999/111')]).every(c=>!c.automatic)).toBe(true);
 });
 it('matches broken NEFT card receipt text even without a preceding bill statement',()=>expect(candidates([bank(1,'DEBIT',1,'NEFT/REF/HDFCH12345678901')],[receipt(1,'HDFCH12345678901_Payment_Receive d_NEFT')])).toMatchObject([{type:'CARD_PAYMENT',automatic:true}]));
 it('requires confirmation for a bank debit lacking card-purpose evidence',()=>expect(candidates([bank(1,'DEBIT',1,'Unknown transfer')],[receipt(1)])).toMatchObject([{type:'CARD_PAYMENT',automatic:false}]));
 it('uses verified owned destination evidence, without treating an owner name alone as a match',()=>{
  const left=bank(1,'DEBIT',1,'UPI/HOLDER/verified@bank'),right=bank(2,'CREDIT',2,'Received',{account:{...account(2),identityAliases:{vpas:['VERIFIED@BANK']}}});
  expect(candidates([left,right])).toMatchObject([{type:'SELF_TRANSFER',automatic:true}]);
  expect(candidates([bank(1,'DEBIT',1,'UPI TEST HOLDER'),bank(2,'CREDIT',2,'Received')])).toMatchObject([{automatic:false}]);
 });
 it('does not use merchant refunds, estimated dates, different currencies or other workspaces',()=>{
  expect(candidates([bank(1,'DEBIT',1,'Unknown')],[receipt(1,'Swiggy refund')])).toHaveLength(0);
  expect(candidates([bank(1,'DEBIT',1,'IFT/123456789012/1')],[receipt(1,'PAYMENT RECEIVED',{sourceDetails:{dateEstimated:true}})])).toHaveLength(0);
  expect(candidates([bank(1,'DEBIT',1,'UPI/123456789012'),bank(2,'CREDIT',2,'UPI/123456789012',{currency:'USD'})])).toHaveLength(0);
  expect(candidates([bank(1,'DEBIT',1,'UPI/123456789012'),bank(2,'CREDIT',2,'UPI/123456789012',{account:{...account(2),userId:2}})])).toHaveLength(0);
 });
});
