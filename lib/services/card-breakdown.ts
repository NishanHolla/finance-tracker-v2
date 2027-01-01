import {cashSpending,resolveTag,orderedRules} from '../tags/resolve';
const money=(n:number)=>Math.round(n*100)/100;
export function isCardRepayment(description:string){
 const compact=description.toLowerCase().replace(/[^a-z0-9]/g,'');
 if(/paymentreceivedneft|paymentreceivedthank|paymentreceive[d]?neft/.test(compact))return true;
 return /\bcredit card payment(?:net|\b)/i.test(description)||/\b(?:pymnt rcv bbps|bbps pmt)\b/i.test(description)||/\b(?:payment received|payment thank ?you|payment received thank|payment reversal adjustment|bill payment|payment credited|neft payment|bbps(?: cc)? payment|credit card payment|cc payment|mb\/ib payment)\b/i.test(description)||/^(?:payment$|repayment\b|ift\/|upi\/\d{12}\/\d{6}\/?$|nefto0)/i.test(description.trim());
}
export function resolveCardLine(line:any,rules:any[]){
 const row={...line,reviewSource:'CREDIT_CARD',notes:line.description,tagSelection:line.hasTagOverride?{tag:line.tag||null}:null};
 const effectiveTag=resolveTag(row,rules);
 // A repayment reduces card debt; it is never a merchant refund or cash income.
 if(line.direction==='CREDIT'&&!line.hasTagOverride&&effectiveTag.tagSource==='UNMARKED'&&isCardRepayment(line.description))return {...row,effectiveTag:{...effectiveTag,category:'TRANSFER',automatic:true}};
 return {...row,effectiveTag};
}
export function cardBillBreakdown(bill:any,statement:any,rules:any[],coverageLimit?:number){
 const sorted=orderedRules(rules);
 const resolved=statement.lines.map((line:any)=>resolveCardLine(line,sorted));
 const converted=new Set<number>();
 for(const credit of resolved.filter((r:any)=>r.direction==='CREDIT'&&r.effectiveTag.eventType==='EMI_ADJUSTMENT')){
  const purchases=resolved.filter((r:any)=>r.direction==='DEBIT'&&!converted.has(r.id)&&r.effectiveTag.eventType!=='EMI_ADJUSTMENT'&&cashSpending(r)>0&&Number(r.amount)===Number(credit.amount)&&+new Date(r.timestamp)<=+new Date(credit.timestamp));
  if(purchases.length===1)converted.add(purchases[0].id);
 }
 const details=resolved.filter((row:any)=>!converted.has(row.id)).map((row:any)=>{
  // Billing statements carry instalment principal; purchase-date activity keeps
  // the original purchase instead. Conversion adjustments are never refunds.
  const principal=row.direction==='DEBIT'&&row.effectiveTag.eventType==='EMI_ADJUSTMENT';
  return {lineId:row.id,amount:principal?Number(row.amount):cashSpending(row),category:principal?'Loan repayments':row.effectiveTag.spendingCategory||'Unmarked spending',merchant:row.description,unmarked:principal?false:row.effectiveTag.isUnmarkedSpending||row.direction==='CREDIT'&&!row.effectiveTag.spendingCategory};
 }).filter((part:any)=>part.amount!==0);
 const net=money(details.reduce((sum:number,p:any)=>sum+p.amount,0)),paid=Number(bill.amount),covered=Math.min(paid,Math.max(0,net),coverageLimit??Infinity);
 const factor=net>0?covered/net:0;
 const parts=details.map((part:any)=>({...part,amount:money(part.amount*factor)})).filter((part:any)=>part.amount!==0);
 // Carry rounding into the largest positive part so detail always reconciles exactly.
 if(parts.length){const adjustment=money(covered-parts.reduce((s:number,p:any)=>s+p.amount,0));const largest=parts.reduce((a:any,b:any)=>a.amount>b.amount?a:b);largest.amount=money(largest.amount+adjustment);}
 const remainder=money(paid-covered);
 if(remainder)parts.push({amount:remainder,category:'Card bills (unitemised)',merchant:'Card spending without statement detail',unmarked:false});
 return {spendingParts:parts,cardBreakdown:{statementId:statement.id,cardAccountId:statement.accountId,name:statement.name,netPurchases:net,covered,unitemised:remainder,scaled:net>paid,unreviewedCredits:resolved.filter((r:any)=>r.direction==='CREDIT'&&r.effectiveTag.category==='UNCLASSIFIED').length}};
}
export const cardPaymentInclude={billTransaction:{include:{tagSelection:{include:{tag:true}},auditLabel:true,paymentInstrument:true,account:{include:{product:true}}}}} as const;
export function statementPaymentIds(statement:any):number[]{
 return [...new Set<number>([...(statement.payments||[]).map((p:any)=>p.billTransactionId),...(statement.billTransactionId?[statement.billTransactionId]:[])])];
}
export function enrichCardBills(rows:any[],statements:any[],rules:any[]){
 const linked=new Map<number,{statement:any;limit:number}>(),sorted=orderedRules(rules);
 for(const statement of statements){
  const ids=statementPaymentIds(statement);
  const bills=ids.map(id=>statement.payments?.find((p:any)=>p.billTransactionId===id)?.billTransaction||rows.find(r=>r.id===id)).filter((bill:any)=>bill&&bill.direction==='DEBIT'&&(!bill.source||bill.source==='BANK_STATEMENT')&&(!bill.status||bill.status==='POSTED')&&(bill.effectiveTag||resolveTag(bill,sorted)).category==='CARD_PAYMENT').sort((a:any,b:any)=>a.id-b.id);
  if(!bills.length)continue;
  const total=bills.reduce((sum:number,bill:any)=>sum+Number(bill.amount),0);
  const covered=cardBillBreakdown({amount:total},statement,sorted).cardBreakdown.covered;
  // Cumulative rounding caps coverage across instalments, independent of date/account filters.
  let cumulative=0,assigned=0;
  for(const bill of bills){cumulative+=Number(bill.amount);const next=Math.round(covered*cumulative/total*100)/100;linked.set(bill.id,{statement,limit:money(next-assigned)});assigned=next;}
 }
 return rows.map(row=>{const match=linked.get(row.id);return match&&row.direction==='DEBIT'&&row.effectiveTag?.category==='CARD_PAYMENT'?{...row,linkedCardAccountId:match.statement.accountId,...cardBillBreakdown(row,match.statement,rules,match.limit)}:row;});
}
export function spendingDetailParts(row:any){return row.spendingParts||[{amount:cashSpending(row),category:row.spendingCategory||'Unmarked spending',merchant:row.merchant,unmarked:row.isUnmarkedSpending}];}
export function matchingSpendingParts(row:any,filters:any){
 return spendingDetailParts(row).filter((part:any)=>(!filters.category||part.category===filters.category)&&(!filters.categories||filters.categories.includes(part.category))&&(!filters.merchant||part.merchant===filters.merchant)&&(!filters.unmarked||part.unmarked));
}
export function matchesSpendingDetail(row:any,filters:any){return !(filters.category||filters.categories||filters.merchant||filters.unmarked)||matchingSpendingParts(row,filters).length>0;}
