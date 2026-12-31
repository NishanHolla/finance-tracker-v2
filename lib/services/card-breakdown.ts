import {cashSpending,resolveTag,orderedRules} from '../tags/resolve';
const money=(n:number)=>Math.round(n*100)/100;
export function resolveCardLine(line:any,rules:any[]){
 const row={...line,notes:line.description,tagSelection:line.hasTagOverride?{tag:line.tag||null}:null};
 const effectiveTag=resolveTag(row,rules);
 // A repayment reduces card debt; it is never a merchant refund or cash income.
 if(line.direction==='CREDIT'&&!line.hasTagOverride&&effectiveTag.tagSource==='UNMARKED'&&/\b(?:payment received|payment thank ?you|payment received thank|payment reversal adjustment|bill payment|payment credited|neft payment|bbps payment)\b/i.test(line.description))return {...row,effectiveTag:{...effectiveTag,category:'TRANSFER',automatic:true}};
 return {...row,effectiveTag};
}
export function cardBillBreakdown(bill:any,statement:any,rules:any[]){
 const sorted=orderedRules(rules);
 const resolved=statement.lines.map((line:any)=>resolveCardLine(line,sorted));
 const details=resolved.map((row:any)=>({lineId:row.id,amount:cashSpending(row),category:row.effectiveTag.spendingCategory||'Unmarked spending',merchant:row.description,unmarked:row.effectiveTag.isUnmarkedSpending||row.direction==='CREDIT'&&!row.effectiveTag.spendingCategory})).filter((part:any)=>part.amount!==0);
 const net=money(details.reduce((sum:number,p:any)=>sum+p.amount,0)),paid=Number(bill.amount),covered=Math.min(paid,Math.max(0,net));
 const factor=net>0?covered/net:0;
 const parts=details.map((part:any)=>({...part,amount:money(part.amount*factor)})).filter((part:any)=>part.amount!==0);
 // Carry rounding into the largest positive part so detail always reconciles exactly.
 if(parts.length){const adjustment=money(covered-parts.reduce((s:number,p:any)=>s+p.amount,0));const largest=parts.reduce((a:any,b:any)=>a.amount>b.amount?a:b);largest.amount=money(largest.amount+adjustment);}
 const remainder=money(paid-covered);
 if(remainder)parts.push({amount:remainder,category:'Card bills (unitemised)',merchant:'Card spending without statement detail',unmarked:false});
 return {spendingParts:parts,cardBreakdown:{statementId:statement.id,name:statement.name,netPurchases:net,covered,unitemised:remainder,scaled:net>paid,unreviewedCredits:resolved.filter((r:any)=>r.direction==='CREDIT'&&r.effectiveTag.category==='UNCLASSIFIED').length}};
}
export function enrichCardBills(rows:any[],statements:any[],rules:any[]){
 const linked=new Map(statements.filter(s=>s.billTransactionId).map(s=>[s.billTransactionId,s]));
 return rows.map(row=>{const statement=linked.get(row.id);return statement&&row.direction==='DEBIT'&&row.effectiveTag?.category==='CARD_PAYMENT'?{...row,...cardBillBreakdown(row,statement,rules)}:row;});
}
export function spendingDetailParts(row:any){return row.spendingParts||[{amount:cashSpending(row),category:row.spendingCategory||'Unmarked spending',merchant:row.merchant,unmarked:row.isUnmarkedSpending}];}
export function matchingSpendingParts(row:any,filters:any){
 return spendingDetailParts(row).filter((part:any)=>(!filters.category||part.category===filters.category)&&(!filters.categories||filters.categories.includes(part.category))&&(!filters.merchant||part.merchant===filters.merchant)&&(!filters.unmarked||part.unmarked));
}
export function matchesSpendingDetail(row:any,filters:any){return !(filters.category||filters.categories||filters.merchant||filters.unmarked)||matchingSpendingParts(row,filters).length>0;}
