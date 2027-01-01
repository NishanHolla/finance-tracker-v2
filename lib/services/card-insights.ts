import {buildInsights} from './insights';
import {resolveCardLine,statementPaymentIds} from './card-breakdown';
import {orderedRules} from '../tags/resolve';
const money=(value:number)=>Math.round(value*100)/100;

/** Purchase activity is a separate lens; never add it to recorded bank spending. */
export function buildCardInsights(accounts:any[],statements:any[],rules:any[],from:string,to:string){
 const sorted=orderedRules(rules),accountMap=new Map(accounts.map(account=>[account.id,account]));
 const seen=new Set<string>();let duplicates=0;
 const entries=statements.flatMap(statement=>statement.lines.flatMap((line:any)=>{
  const key=statement.accountId+':'+(line.fingerprint||line.id);
  if(seen.has(key)){duplicates++;return [];}seen.add(key);
  const resolved=resolveCardLine(line,sorted),tag=resolved.effectiveTag;
  const type=tag.eventType==='EMI_ADJUSTMENT'?'adjustment':line.direction==='DEBIT'?(tag.category==='TRANSFER'?'adjustment':'charge'):tag.category==='TRANSFER'?'repayment':tag.category==='REFUND'?'refund':tag.category==='INCOME'?'reward':'unreviewed';
  // Card income/savings tags describe card detail, not cash income or portfolio flows.
  const effectiveTag=line.direction==='DEBIT'&&type==='charge'&&tag.category!=='EXPENSE'?{...tag,category:'EXPENSE',spendingCategory:tag.spendingCategory||'Unmarked spending',isUnmarkedSpending:tag.isUnmarkedSpending??!tag.spendingCategory}:line.direction==='CREDIT'&&type!=='refund'?{...tag,category:'TRANSFER',spendingCategory:null,isUnmarkedSpending:false}:tag;
  return [{...line,accountId:statement.accountId,account:accountMap.get(statement.accountId),notes:line.description,sourceStatementId:statement.sourceStatementId,cardStatementId:statement.id,cardEntryType:type,effectiveTag,effectiveChannel:{channel:'CREDIT_CARD',channelName:'Credit-card purchase'},timestamp:new Date(line.timestamp)}];
 }));
 const report=buildInsights(accounts.map(a=>({...a,openingBalance:0,openedOn:null})),entries,from,to);
 const entryMap=new Map(entries.map(entry=>[entry.id,entry]));
 const selected=entries.filter(row=>row.timestamp.toISOString().slice(0,10)>=from&&row.timestamp.toISOString().slice(0,10)<=to);
 const total=(type:string)=>money(selected.filter(row=>row.cardEntryType===type).reduce((sum,row)=>sum+Number(row.amount),0));
 const monthly=report.months.map(month=>{
  const rows=selected.filter(row=>row.timestamp.toISOString().startsWith(month.month));
  const sum=(type:string)=>rows.length?money(rows.filter(row=>row.cardEntryType===type).reduce((n,row)=>n+Number(row.amount),0)):null;
  return {...month,charges:sum('charge'),refunds:sum('refund'),rewards:sum('reward'),repayments:sum('repayment')};
 });
 const byCard=accounts.map(account=>{
  const rows=selected.filter(row=>row.accountId===account.id),reports=statements.filter(statement=>statement.accountId===account.id);
  const sum=(type:string)=>money(rows.filter(row=>row.cardEntryType===type).reduce((n,row)=>n+Number(row.amount),0));
  return {id:account.id,name:account.nickname||account.product?.name,charges:sum('charge'),refunds:sum('refund'),net:money(sum('charge')-sum('refund')),entries:rows.length,statements:reports.length,linkedStatements:reports.filter(statement=>statementPaymentIds(statement).length).length,months:report.months.map(month=>{const entries=rows.filter(row=>row.timestamp.toISOString().startsWith(month.month));return entries.length?money(entries.reduce((sum,row)=>sum+(row.cardEntryType==='charge'?Number(row.amount):row.cardEntryType==='refund'?-Number(row.amount):0),0)):null;})};
 });
 return {...report,schemaVersion:15,mode:'cards',months:monthly,cardSummary:{charges:total('charge'),refunds:total('refund'),rewards:total('reward'),repayments:total('repayment'),unreviewedCredits:total('unreviewed'),unreviewedCreditCount:selected.filter(row=>row.cardEntryType==='unreviewed').length,estimatedDates:selected.filter(row=>row.sourceDetails?.dateEstimated).length,duplicateRowsExcluded:duplicates,byCard},rows:report.rows.map(row=>{const entry=entryMap.get(row.id)!;return {...row,cardStatementId:entry.cardStatementId,cardEntryType:entry.cardEntryType,sourceDetails:entry.sourceDetails};}),examples:[],quality:{...report.quality,undatedOpenings:0},patterns:[{title:'Card purchase dates and bank payment dates are separate',detail:'This view includes imported statements whether linked or not. Purchases and classified refunds use card transaction dates; repayments and rewards are displayed separately. These amounts are never added to bank cash-flow totals.'},...report.patterns.filter(p=>!p.title.startsWith('Period comparison'))]};
}
