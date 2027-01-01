import { describe, it, expect } from 'vitest';
import { transferCandidates, assertBankStatement } from '../lib/services/bank-transfers';
import { lineFromText } from '../lib/parsers/pdf-text';
import { buildAuditReport } from '../lib/services/audit-report';
const row = (id:number, direction:string, accountId:number, changes:any={}) => ({ id, direction, accountId, amount:'100', currency:'INR', source:'BANK_STATEMENT', status:'POSTED', timestamp:new Date('2026-01-05'), notes:'UPI/123456789012/transfer', account:{userId:1,product:{type:'SAVINGS'}}, ...changes });
describe('bank-statement transfer matching',()=>{
 it('automatically matches a unique shared payment reference without creating entries',()=>{
  expect(transferCandidates([row(1,'DEBIT',1),row(2,'CREDIT',2)])).toMatchObject([{debitId:1,creditId:2,automatic:true}]);
 });
 it('requires review for same-amount coincidences and ambiguous partners',()=>{
  expect(transferCandidates([row(1,'DEBIT',1),row(2,'CREDIT',2,{notes:'Other narration'})])[0].automatic).toBe(false);
  expect(transferCandidates([row(1,'DEBIT',1),row(2,'CREDIT',2),row(3,'CREDIT',3)]).every(p=>!p.automatic)).toBe(true);
 });
 it('prefers a shared reference over a competing verified VPA match after identities have been learned',()=>{
  const debit=row(1,'DEBIT',1,{notes:'UPI/123456789012/holder@bank'});
  const reference=row(2,'CREDIT',2);
  const identity=row(3,'CREDIT',3,{notes:'Unrelated equal credit',account:{userId:1,product:{type:'SAVINGS'},identityAliases:{vpas:['HOLDER@BANK']}}});
  const matches=transferCandidates([debit,reference,identity]);
  expect(matches.find(p=>p.creditId===2)?.automatic).toBe(true);
  expect(matches.find(p=>p.creditId===3)?.automatic).toBe(false);
 });
 it('does not mistake a shared bank account number for a payment reference',()=>{
  expect(transferCandidates([row(1,'DEBIT',1,{notes:'Account 123456789012'}),row(2,'CREDIT',2,{notes:'Account 123456789012'})])[0].automatic).toBe(false);
 });
 it('rejects cross-owner, same-account, foreign-currency, stale, legacy and non-posted pairings',()=>{
  const debit=row(1,'DEBIT',1);
  for(const change of [{accountId:1},{account:{userId:2,product:{type:'SAVINGS'}}},{currency:'USD'},{timestamp:new Date('2026-02-05')},{source:'LEGACY'},{status:'PENDING'},{transferGroup:'already-linked'},{account:{userId:1,product:{type:'CREDIT_CARD'}}}]) expect(transferCandidates([debit,row(2,'CREDIT',2,change)])).toHaveLength(0);
 });
 it('matches a shared NEFT reference across HDFC debit and Kotak credit narrations',()=>{
  const debit=row(10,'DEBIT',246,{amount:'50000',notes:'NEFT DR-KKBK0000424-NISHANHOLLA-HDFCH01368667635 · Ref: HDFCH01368667635'});
  const credit=row(11,'CREDIT',249,{amount:'50000',notes:'NEFT HDFCH01368667635 NISHAN HOLLA HDFC0000001'});
  expect(transferCandidates([debit,credit])).toMatchObject([{debitId:10,creditId:11,strong:true,automatic:true}]);
 });
 it('matches UPI IDs placed after a beneficiary name in DCB and Kotak narrations',()=>{
  const dcbDebit=row(12,'DEBIT',248,{amount:'500',notes:'UPI:PAY:567023163711/NISHAN HOLLA /Kotak Mahi'});
  const kotakCredit=row(13,'CREDIT',249,{amount:'500',notes:'UPI/NISHAN HOLLA/567023163711/UPI · Ref: UPI-530431067738'});
  const kotakDebit=row(14,'DEBIT',249,{amount:'5000',notes:'UPI/hollanishan-7@/DCBL/622680698209/UPI · Ref: UPI-622690913952'});
  const dcbCredit=row(15,'CREDIT',248,{amount:'5000',notes:'UPI:REC:622680698209/NISHAN HOLLA /Kotak Mahi'});
  expect(transferCandidates([dcbDebit,kotakCredit,kotakDebit,dcbCredit])).toMatchObject([
   {debitId:12,creditId:13,strong:true,automatic:true},
   {debitId:14,creditId:15,strong:true,automatic:true},
  ]);
 });
 it('rejects card statements but permits bank narrations mentioning card payments',()=>{
  expect(()=>assertBankStatement([lineFromText('CREDIT CARD STATEMENT'),lineFromText('Minimum amount due 500')])).toThrow('Credit-card statements');
  expect(()=>assertBankStatement([lineFromText('Savings Account Statement'),lineFromText('05/01/2026 Credit card bill payment 100')])).not.toThrow();
 });
 it('keeps card bill payments separate from itemized spending and ignores matched transfers',()=>{
  const result=buildAuditReport({profile:{openingDate:new Date('2026-01-01')},jobs:[],events:[],accounts:[],goldRate:null,stagingCount:0,answers:[],asOf:'2026-01-31',transactions:[row(1,'DEBIT',1,{auditLabel:{category:'CARD_PAYMENT'}}),row(2,'DEBIT',1,{transferGroup:'group',auditLabel:{category:'EXPENSE'}})]});
  expect(result.summary.confirmedCardPayments).toBe(100);expect(result.summary.confirmedStatementSpending).toBe(0);expect(result.summary.unclassifiedDebits).toBe(0);
 });
});
