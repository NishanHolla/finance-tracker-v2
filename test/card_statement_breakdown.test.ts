import {describe,it,expect} from 'vitest';
import {parseCreditCardLines} from '../lib/parsers/credit-card';
import {textPdf} from './fixtures/pdf';
import {lineFromText,extractPdfLines} from '../lib/parsers/pdf-text';
import {cardBillBreakdown,enrichCardBills,resolveCardLine,matchesSpendingDetail,matchingSpendingParts} from '../lib/services/card-breakdown';
import {buildInsights} from '../lib/services/insights';
const tag={id:1,name:'Groceries',kind:'SPENDING'};
const line=(id:number,amount:number,changes:any={})=>({id,amount,direction:'DEBIT',timestamp:new Date('2026-01-01'),description:'Synthetic shop',hasTagOverride:true,tag,...changes});
const bill={id:10,accountId:1,amount:10000,direction:'DEBIT',timestamp:new Date('2026-02-15'),notes:'Synthetic card bill',account:{nickname:'Synthetic bank'},effectiveTag:{category:'CARD_PAYMENT',spendingCategory:'Card bills',isUnmarkedSpending:false},effectiveChannel:{channel:'UNMARKED'}};
const statement=(lines:any[])=>({id:'synthetic',name:'Synthetic statement',billTransactionId:10,lines});
describe('credit-card PDF review',()=>{
 it('uses PDF column positions for debit and credit amounts, including blank or zero columns',async()=>{
  const lines=await extractPdfLines(textPdf([[{text:'Date',x:40,y:750},{text:'Description',x:150,y:750},{text:'Debit',x:360,y:750},{text:'Credit',x:460,y:750},{text:'01/01/2026',x:40,y:730},{text:'Synthetic shop',x:150,y:730},{text:'100.00',x:360,y:730},{text:'0.00',x:460,y:730},{text:'02/01/2026',x:40,y:710},{text:'Synthetic refund',x:150,y:710},{text:'25.00',x:460,y:710}]]));
  expect(parseCreditCardLines(lines).map(row=>[row.debit,row.credit])).toEqual([['100.00',''],['','25.00']]);
 });

 it('reads purchases and credits without requiring a running bank balance',()=>{
  const rows=parseCreditCardLines(['01/01/2026 Synthetic shop 1,000.00 DR','02/01/2026 Synthetic refund 100.00 CR','03/01/2026 Payment received 500.00 CR'].map(t=>lineFromText(t)));
  expect(rows.map(r=>[r.debit,r.credit,r.balance])).toEqual([['1000.00','',''],['','100.00',''],['','500.00','']]);
 });
 it('leaves unsigned directions and foreign conversion rows for review',()=>{
  const [row]=parseCreditCardLines([lineFromText('01/01/2026 Synthetic shop 100.00')]);
  expect(row.debit).toBe('');expect(row.credit).toBe('');expect(row.reviewAmount).toBe('100.00');
  const [fx]=parseCreditCardLines([lineFromText('01/01/2026 Foreign shop 10.00 USD 850.00 DR')]);
  expect(fx.debit).toBe('');expect(fx.reviewNote).toContain('Multiple amounts');
 });
 it('handles posting dates while rejecting incomplete date rows and summary rows',()=>{
  const rows=parseCreditCardLines(['01/01/2026 02/01/2026 Synthetic shop 100.00 DR','03/01/2026 Opening balance 1000.00 DR','04/01 Synthetic 10.00 DR'].map(t=>lineFromText(t)));
  expect(rows).toHaveLength(1);expect(rows[0].description).toBe('Synthetic shop');expect(rows[0].date).toBe('2026-01-01');
 });
});
describe('bank bills enriched by separate card detail',()=>{
 it('finds the original bank bill when drilling into itemised categories, merchants or unmarked detail',()=>{
  const row={...bill,...cardBillBreakdown(bill,statement([line(1,7000)]),[])};
  expect(matchesSpendingDetail(row,{category:'Groceries',merchant:'Synthetic shop'})).toBe(true);
  expect(matchesSpendingDetail(row,{category:'Dining'})).toBe(false);
  expect(matchesSpendingDetail(row,{unmarked:true})).toBe(false);
  expect(matchingSpendingParts(row,{category:'Groceries'}).reduce((sum:number,part:any)=>sum+part.amount,0)).toBe(7000);
 });

 it('keeps missing statement amounts as spending and does not change bank cash totals',()=>{
  const detail=cardBillBreakdown(bill,statement([line(1,7000)]),[]);
  expect(detail.cardBreakdown).toMatchObject({covered:7000,unitemised:3000,scaled:false});
  expect(detail.spendingParts.reduce((s:number,p:any)=>s+p.amount,0)).toBe(10000);
  const [enriched]=enrichCardBills([bill],[statement([line(1,7000)])],[]);
  const result=buildInsights([{id:1,nickname:'Synthetic bank',openingBalance:20000}], [enriched],'2026-02-01','2026-02-28');
  expect(result.summary.spend).toBe(10000);expect(result.summary.change).toBe(-10000);expect(result.summary.card).toBe(10000);
  expect(result.categories).toEqual([{name:'Groceries',value:7000},{name:'Card bills (unitemised)',value:3000}]);
  expect(result.daily.at(-1)?.balance).toBe(10000);
 });
 it('retains the full original bill when there is no linked statement or the link becomes ineligible',()=>{
  expect(enrichCardBills([bill],[],[])[0]).toBe(bill);
  const reclassified={...bill,effectiveTag:{category:'TRANSFER'}};
  expect(enrichCardBills([reclassified],[statement([line(1,7000)])],[])[0]).toBe(reclassified);
 });
 it('allocates partial payments proportionally and reconciles rounding exactly',()=>{
  const detail=cardBillBreakdown({...bill,amount:1},statement([line(1,1),line(2,1),line(3,1)]),[]);
  expect(detail.cardBreakdown.scaled).toBe(true);expect(detail.cardBreakdown.unitemised).toBe(0);
  expect(detail.spendingParts.reduce((s:number,p:any)=>s+p.amount,0)).toBe(1);
 });
 it('deducts classified refunds, excludes repayments and flags unknown credits',()=>{
  const result=cardBillBreakdown(bill,statement([line(1,7000),line(2,1000,{direction:'CREDIT'}),line(3,6000,{direction:'CREDIT',hasTagOverride:false,tag:null,description:'PAYMENT RECEIVED THANK YOU'}),line(4,200,{direction:'CREDIT',hasTagOverride:false,tag:null,description:'Unknown credit'})]),[]);
  expect(result.cardBreakdown).toMatchObject({netPurchases:6000,covered:6000,unitemised:4000,unreviewedCredits:1});
 });
 it('does not fabricate categories when net card spending is zero or negative',()=>{
  const result=cardBillBreakdown(bill,statement([line(1,50),line(2,100,{direction:'CREDIT'})]),[]);
  expect(result.cardBreakdown.covered).toBe(0);expect(result.spendingParts).toEqual([{amount:10000,category:'Card bills (unitemised)',merchant:'Card spending without statement detail',unmarked:false}]);
 });
 it('applies saved rules and individual overrides to card detail while preserving fractional marked/unmarked totals',()=>{
  const rules=[{id:1,enabled:true,normalizedPhrase:'synthetic shop',direction:'DEBIT',tag,updatedAt:new Date()}];
  expect(resolveCardLine(line(1,50,{hasTagOverride:false,tag:null}),rules).effectiveTag.tagName).toBe('Groceries');
  const detail=statement([line(1,3000,{hasTagOverride:false,tag:null}),line(2,4000)]);
  const result=buildInsights([{id:1,openingBalance:20000}],enrichCardBills([bill],[detail],[]),'2026-02-01','2026-02-28');
  expect(result.summary).toMatchObject({spend:10000,marked:7000,unmarked:3000});
  expect(result.months[0]).toMatchObject({spend:10000,marked:7000,unmarked:3000});
  expect(result.categories.reduce((s,c)=>s+c.value,0)).toBe(10000);
 });
 it('attributes enriched spending to the bill date, not card purchase dates',()=>{
  const result=buildInsights([{id:1,openingBalance:20000}],enrichCardBills([bill],[statement([line(1,7000)])],[]),'2026-01-01','2026-01-31');
  expect(result.summary.spend).toBe(0);expect(result.categories).toHaveLength(0);
 });
});

describe('EMI billing allocation',()=>{
 const line=(id:number,description:string,amount:number,direction='DEBIT')=>({id,description,amount,direction,timestamp:new Date('2026-01-15')});
 it('itemises instalment principal and fees while the original purchase remains in card activity',()=>{
  const result=cardBillBreakdown({amount:110},{id:'emi',lines:[line(1,'Principal Amount Amortization',100),line(2,'EMI processing fee',10)]},[]);
  expect(result.cardBreakdown.covered).toBe(110);
  expect(result.spendingParts.find((p:any)=>p.category==='Loan repayments')?.amount).toBe(100);
 });
 it('removes a uniquely identified converted purchase from billing detail without treating conversion as a refund',()=>{
  const result=cardBillBreakdown({amount:110},{id:'emi',lines:[line(1,'SWIGGY FOOD',600),line(2,'EMI Conversion credit adjustment',600,'CREDIT'),line(3,'Principal Amount Amortization',100),line(4,'EMI processing fee',10)]},[]);
  expect(result.cardBreakdown.netPurchases).toBe(110);
  expect(result.spendingParts.some((p:any)=>p.lineId===1||p.lineId===2)).toBe(false);
 });
});
