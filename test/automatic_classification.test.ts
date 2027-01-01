import {describe,it,expect} from 'vitest';
import {automaticTag} from '../lib/tags/defaults';
import {resolveTag,orderedRules} from '../lib/tags/resolve';
import {contextualClassifications} from '../lib/services/contextual-classification';
import {buildCardInsights} from '../lib/services/card-insights';
describe('automatic Indian merchant and event classification',()=>{
 it.each([
  ['SWIGGY FOOD BANGALORE','Food delivery'],['SWIGGYINSTAMARTPVTLTD','Groceries'],['SWIGGY DINEOUT','Dining'],['DISTRICTDINNING + 23','Dining'],['DISTRICT MOVIE TICKET R','Entertainment'],['PVR CINEMAS','Entertainment'],['INOX','Entertainment'],['BIG TREE ENTERTAINMENT MUMBAI','Entertainment'],['GOOGLEPLAYMUMBAI','Entertainment'],['NETFLIX','Subscriptions'],['UPI/KUSHI FOODS WHITEFIE','Dining'],['POS CAFE COFFEE DAY','Dining'],['HINDUSTAN PETROLEUM CO','Fuel'],['Myntra designs','Shopping'],['APOLLOPHARMACY','Health'],['NEFT BESCOM','Utilities'],['AIRTEL BILL PAYMENT','Utilities'],['811 SUPER PROGRAM FEE','Bank fees'],
 ])('classifies %s without user confirmation',(description,name)=>expect(automaticTag(description,'DEBIT')?.name).toBe(name));
 it.each(['UPI coffee@mairtel','UPI-PESUNIVERSITY-PESUNIVERSITY.PAYU@MAIRTEL','UPI-ORMMAE-ORMAE.RZP@RXAIRTEL','DIAMONDDISTRICTBANGALORE@ICICI','NEFT A PERSON','Amazon Pay India','Paytm','CRED Club','ETERNAL LIMITED'])('does not invent a purpose from %s',text=>expect(automaticTag(text,'DEBIT')).toBeNull());
 it('does not turn merchant credits into refunds without evidence',()=>{
  expect(automaticTag('SWIGGY','CREDIT','CARD')).toBeNull();
  expect(automaticTag('VISA-REFUND/SWIGGY FOOD','CREDIT')).toMatchObject({kind:'SPENDING',name:'Food delivery',eventType:'REFUND'});
  expect(automaticTag('ADJ 5% Swiggy ORNGE CBReversal','CREDIT','CARD')).toMatchObject({kind:'INCOME',eventType:'REWARD_ADJUSTMENT'});
  expect(automaticTag('ADJ 5% Swiggy','DEBIT','CARD')).toMatchObject({name:'Other spending'});
 });
 it('preserves explicit choices, explicit unmarked exceptions and saved rules',()=>{
  const row={notes:'SWIGGY',direction:'DEBIT'};
  expect(resolveTag({...row,tagSelection:{tag:null}},[]).category).toBe('UNCLASSIFIED');
  const tag={id:1,name:'Business expenses',kind:'SPENDING'};
  const rules=orderedRules([{id:1,normalizedPhrase:'swiggy',enabled:true,direction:'DEBIT',updatedAt:new Date(),tag}]);
  expect(resolveTag(row,rules).tagName).toBe('Business expenses');
  expect(resolveTag({...row,transferGroup:'confirmed'},[]).category).toBe('TRANSFER');
 });
 it('uses a confirmed Swiggy preference for the corporate alias without inventing one for a fresh workspace',()=>{
  const row={notes:'BUNDL TECHNOLOGIESBENGALURU',direction:'DEBIT'};
  expect(resolveTag(row,[]).category).toBe('UNCLASSIFIED');
  const rules=orderedRules([{id:1,normalizedPhrase:'swiggy',enabled:true,direction:'DEBIT',updatedAt:new Date(),tag:{id:1,kind:'SPENDING',name:'Food delivery'}}]);
  expect(resolveTag(row,rules)).toMatchObject({category:'EXPENSE',tagName:'Food delivery',tagSource:'AUTOMATIC'});
  expect(resolveTag({...row,direction:'CREDIT'},rules).category).toBe('UNCLASSIFIED');
 });
 it('requires recurring corporate evidence rather than five-digit family credits',()=>{
  const rows=[0,1,2].map((i)=>({id:i,accountId:1,timestamp:new Date(`2026-0${i+1}-28`),amount:50000,direction:'CREDIT',notes:`NEFT CR-HDFC0000123-EXAMPLE TECHNOLOGY PRIVATE LIMITED-HDFCH12345678${i}`,effectiveTag:{category:'UNCLASSIFIED'}}));
  expect(contextualClassifications(rows,[]).size).toBe(3);
  expect(contextualClassifications(rows.map(r=>({...r,notes:'UPI/FAMILY MEMBER/123456789012'})),[]).size).toBe(0);
  expect(contextualClassifications(rows.map(r=>({...r,notes:'NEFT GROWW INVEST TECH PRIVATE LIMITED'})),[]).size).toBe(0);
 });
 it('does not infer ownership from a VPA shared with the source account',()=>{
  const row={id:1,accountId:1,timestamp:new Date('2026-01-15'),amount:500,direction:'DEBIT',notes:'UPI holder@bank',effectiveTag:{category:'UNCLASSIFIED'}};
  expect(contextualClassifications([row],[{id:1,identityAliases:{vpas:['HOLDER@BANK']}},{id:2,identityAliases:{vpas:['HOLDER@BANK']}}]).size).toBe(0);
  expect(contextualClassifications([row],[{id:2,identityAliases:{vpas:['HOLDER@BANK']}}]).get(1)?.kind).toBe('TRANSFER');
 });
 it('requires additional beneficiary evidence for shared bank branch card routes',()=>{
  expect(resolveTag({notes:'NEFT HDFC0000128 OTHER BENEFICIARY',direction:'DEBIT'},[]).category).toBe('UNCLASSIFIED');
  expect(resolveTag({notes:'NEFT HDFC0000128 CREDIT CARD PAYMENT',direction:'DEBIT'},[]).category).toBe('CARD_PAYMENT');
  expect(resolveTag({notes:'NEFT IDFB0010225 OTHER BENEFICIARY',direction:'DEBIT'},[]).category).toBe('UNCLASSIFIED');
 });
 it('retains the purchase once and separates EMI conversion/principal from purchase activity',()=>{
  const account={id:1,nickname:'Card',product:{name:'Card'}},make=(id:number,description:string,amount:number,direction='DEBIT')=>({id,fingerprint:String(id),timestamp:new Date('2026-01-15'),description,amount,direction});
  const report=buildCardInsights([account],[{id:'one',accountId:1,lines:[make(1,'Original purchase',21175),make(2,'EMI Conversion credit adjustment',21175,'CREDIT'),make(3,'Principal Amount Amortization',3413.35),make(4,'EMI processing fee',249)]}],[],'2026-01-01','2026-01-31');
  expect(report.summary.spend).toBe(21424);expect(report.cardSummary.repayments).toBe(0);
 });
});
