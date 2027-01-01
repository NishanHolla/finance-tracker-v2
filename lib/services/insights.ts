import {SPENDING_CHANNELS,resolveSpendingChannel} from '../channels/resolve';
import { cashSpending } from '../tags/resolve';
import {AUTOMATION_VERSION} from '../tags/defaults';
import { ledgerCategory } from './audit-report';
const day = (value: any) => new Date(value).toISOString().slice(0,10);
const money = (value:number) => Math.round(value*100)/100;
const sum = (rows:any[],key:string) => money(rows.reduce((n,r)=>n+Number(r[key]||0),0));
const monthLabel = (key:string) => new Date(key+'-01T00:00:00Z').toLocaleDateString('en-IN',{month:'short',year:'2-digit',timeZone:'UTC'});
const median = (numbers:number[]) => {const n=[...numbers].sort((a,b)=>a-b);return n.length%2?n[(n.length-1)/2]:(n[n.length/2-1]+n[n.length/2])/2;};
function narrationMerchant(text:string) {
 const name=text.replace(/\b\d{4}-\d{2}-\d{2}\b/g,' ').replace(/\b\d{6,}\b/g,' ').replace(/\b(?:UPI|NEFT|IMPS|RTGS|UTR|RRN|REF|DR|CR|DEBIT|CREDIT)\b/gi,' ').replace(/[\/|:_]+/g,' ').replace(/\s+/g,' ').trim();
 return (name||text||'Unnamed bank narration').slice(0,90);
}
export function buildInsights(accounts:any[],transactions:any[],from:string,to:string) {
 const rows=transactions.map(t=>{
  const effective=t.effectiveTag||{};const category=ledgerCategory(t);
  const legacyName=t.auditLabel?.spendingCategory||t.merchant?.category?.name;
  const spendingFlow=(t.direction==='DEBIT'&&!['TRANSFER','SAVINGS','INVESTMENT','IGNORE'].includes(category))||(t.direction==='CREDIT'&&category==='REFUND');
  const spendingCategory=spendingFlow?(effective.spendingCategory||legacyName||({TAX:'Tax',CARD_PAYMENT:'Card bills',LOAN_PRINCIPAL:'Loan repayments'} as Record<string,string>)[category]||'Unmarked spending'):null;
  const unmarked=t.direction==='DEBIT'&&!['TRANSFER','SAVINGS','INVESTMENT','IGNORE'].includes(category)&&(effective.isUnmarkedSpending??spendingCategory==='Unmarked spending');
  return {...(t.effectiveChannel||resolveSpendingChannel(t)),spendingParts:t.spendingParts,cardReceiptMatched:Boolean(t.receiptMatch),cardBreakdown:t.cardBreakdown,paymentChannelOverride:t.paymentChannelOverride,userNote:t.userNote,id:t.id,paymentInstrumentId:t.paymentInstrumentId,paymentInstrument:t.paymentInstrument,sourceStatementId:t.sourceStatementId,date:day(t.timestamp),amount:Number(t.amount),direction:t.direction,description:t.notes||t.merchant?.name||'',merchant:t.merchant?.name||narrationMerchant(t.notes||''),account:t.account?.nickname||t.account?.product?.name||'Bank',accountId:t.accountId,accountEnding:t.account?.maskedNumber||null,...effective,category,spendingCategory:unmarked?'Unmarked spending':spendingCategory,isUnmarkedSpending:unmarked,automatic:Boolean(t.transferGroup)||Boolean(effective.automatic)};
 });
 const selected=rows.filter(t=>t.date>=from&&t.date<=to), previousDays=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;
 const previousFrom=day(Date.parse(from)-previousDays*86400000),previous=rows.filter(t=>t.date>=previousFrom&&t.date<from);
 const spend=(r:any)=>cashSpending(r);
 const parts=(r:any)=>r.spendingParts||[{amount:spend(r),category:r.spendingCategory||'Unmarked spending',merchant:r.merchant,unmarked:r.isUnmarkedSpending}];
 const unmarkedSpend=(r:any)=>money(parts(r).filter((p:any)=>p.unmarked).reduce((n:number,p:any)=>n+p.amount,0));
 const income=(r:any)=>r.category==='INCOME'&&r.direction==='CREDIT'?r.amount:0;
 const monthly=new Map<string,any>(),daily=new Map<string,any>();
 for(let date=new Date(from+'T00:00:00Z');day(date)<=to;date.setUTCDate(date.getUTCDate()+1)) {
  const key=day(date),month=key.slice(0,7);
  if(!monthly.has(month))monthly.set(month,{month,label:monthLabel(month),income:0,spend:0,marked:0,unmarked:0,savings:0,tax:0,card:0,loan:0,investment:0,unknown:0,net:0,entries:0,categories:{} as Record<string,number>});
  daily.set(key,{date:key,spend:0,entries:0,net:0,balance:0});
 }
 const categories=new Map<string,number>(),merchants=new Map<string,{name:string,total:number,count:number}>();
 const weekday=Array.from({length:7},(_,i)=>({day:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i],total:0,days:0,average:0}));
 for(const r of selected) {
  const m=monthly.get(r.date.slice(0,7)),d=daily.get(r.date);if(!m||!d)continue;
  const expense=spend(r),net=r.direction==='CREDIT'?r.amount:-r.amount;
  m.entries++;d.entries++;m.income+=income(r);m.spend+=expense;d.spend+=expense;m.net+=net;d.net+=net;
  if(expense){const unmarked=unmarkedSpend(r);m.unmarked+=unmarked;m.marked+=expense-unmarked;}
  if((r.category==='SAVINGS'||r.category==='TRANSFER'&&r.tagKind==='SAVINGS')&&r.direction==='DEBIT')m.savings+=r.amount;
  if(r.category==='LOAN_PRINCIPAL'&&r.direction==='DEBIT')m.loan+=r.amount;
  if(r.category==='TAX'&&r.direction==='DEBIT')m.tax+=r.amount;
  if(r.category==='CARD_PAYMENT'&&r.direction==='DEBIT')m.card+=r.amount;
  if(r.category==='INVESTMENT'&&r.direction==='DEBIT')m.investment+=r.amount;
  m.unknown+=unmarkedSpend(r);
  if(expense) {for(const part of parts(r)){const bucket=part.category;categories.set(bucket,(categories.get(bucket)||0)+part.amount);m.categories[bucket]=(m.categories[bucket]||0)+part.amount;const entry=merchants.get(part.merchant)||{name:part.merchant,total:0,count:0};entry.total+=part.amount;entry.count++;merchants.set(part.merchant,entry);}weekday[(new Date(r.date+'T00:00:00Z').getUTCDay()+6)%7].total+=expense;}
 }
 let running=accounts.filter(a=>!a.openedOn||day(a.openedOn)<from).reduce((s,a)=>s+Number(a.openingBalance),0)+rows.filter(r=>r.date<from).reduce((s,r)=>s+(r.direction==='CREDIT'?r.amount:-r.amount),0);
 for(const d of daily.values()) {running+=accounts.filter(a=>a.openedOn&&day(a.openedOn)===d.date).reduce((s,a)=>s+Number(a.openingBalance),0);running+=d.net;d.balance=money(running);d.spend=money(d.spend);weekday[(new Date(d.date+'T00:00:00Z').getUTCDay()+6)%7].days++;}
 weekday.forEach(w=>{w.total=money(w.total);w.average=money(w.total/Math.max(w.days,1));});
 const months=[...monthly.values()].map(m=>({...m,income:m.entries?money(m.income):null,spend:m.entries?money(m.spend):null,marked:m.entries?money(m.marked):null,unmarked:m.entries?money(m.unmarked):null,savings:m.entries?money(m.savings):null,loan:m.entries?money(m.loan):null,tax:m.entries?money(m.tax):null,card:m.entries?money(m.card):null,investment:m.entries?money(m.investment):null,unknown:m.entries?money(m.unknown):null,net:money(m.net)}));
 const totalSpend=money(selected.reduce((s,r)=>s+spend(r),0)),oldSpend=money(previous.reduce((s,r)=>s+spend(r),0));
 const totalIncome=money(selected.reduce((s,r)=>s+income(r),0)),unknown=selected.filter(r=>r.category==='UNCLASSIFIED');
 const groups=new Map<string,any[]>();for(const r of selected.filter(r=>spend(r)>0)){const group=groups.get(r.merchant)||[];group.push(r);groups.set(r.merchant,group);}
 const recurring=[...groups.entries()].flatMap(([name,group])=>{const distinct=new Set(group.map(r=>r.date.slice(0,7)));if(distinct.size<3||group.length>distinct.size+1)return[];const mid=median(group.map(r=>r.amount));if(group.some(r=>Math.abs(r.amount-mid)>mid*.2))return[];const dates=group.map(r=>Date.parse(r.date)).sort((a,b)=>a-b);const intervals=dates.slice(1).map((d,i)=>(d-dates[i])/86400000);const cadence=median(intervals);if(cadence<25||cadence>35)return[];return[{name,typical:money(mid),months:distinct.size,total:money(group.reduce((n,r)=>n+r.amount,0)),last:group.map(r=>r.date).sort().at(-1)}];}).sort((a,b)=>b.typical-a.typical);
 const categoryRows=[...categories].map(([name,value])=>({name,value:money(value)})).sort((a,b)=>b.value-a.value);
 const merchantRows=[...merchants.values()].map(m=>({...m,total:money(m.total)})).sort((a,b)=>b.total-a.total);
 const weekend=weekday.slice(5).reduce((s,w)=>s+w.total,0)/Math.max(weekday.slice(5).reduce((s,w)=>s+w.days,0),1),workday=weekday.slice(0,5).reduce((s,w)=>s+w.total,0)/Math.max(weekday.slice(0,5).reduce((s,w)=>s+w.days,0),1);
 const patterns:any[]=[];
 const enrichedBills=selected.filter(r=>r.cardBreakdown);if(enrichedBills.length)patterns.push({title:`${enrichedBills.length} card bills enriched with statement detail`,detail:'Bank bill payments remain the spending total. Card categories and merchant detail are allocated to the bill payment date; uncovered amounts stay as unitemised card spending. If statement net purchases exceed the payment, detail is allocated proportionally.'});
 patterns.push({title:'Period comparison needs verified coverage',detail:`Selected period: ₹${totalSpend.toLocaleString('en-IN')} recorded spending; preceding period (${previousFrom} to ${day(Date.parse(from)-86400000)}): ₹${oldSpend.toLocaleString('en-IN')}. Percentage change is withheld because transaction activity alone cannot establish complete statement coverage.`});
 if(workday>0&&weekend>0)patterns.push({title:weekend>workday?`Recorded weekend spending averages ${(weekend/workday).toFixed(1)}× weekdays`:`Recorded weekday spending averages ${(workday/weekend).toFixed(1)}× weekends`,detail:'Average recorded cash spending per calendar day, including unmarked debits. Savings, investments and internal transfers are excluded.'});
 if(categoryRows[0]&&totalSpend>0)patterns.push({title:`${categoryRows[0].name} leads at ${Math.round(categoryRows[0].value/totalSpend*100)}%`,detail:'Share of recorded cash spending after tagged refunds. Unmarked spending is included; savings, investments and internal transfers are excluded.'});
 const small=selected.filter(r=>spend(r)>0&&r.amount<500);if(small.length)patterns.push({title:`${small.length} outgoing payments below ₹500`,detail:`Together they add up to ₹${sum(small,'amount').toLocaleString('en-IN')}. Frequent small payments can be easy to overlook.`});
 const accountInfo=new Map(accounts.map(a=>[a.id,{id:String(a.id),name:`${a.nickname||a.product?.name||'Bank account'}${/\d{4}$/.test(a.maskedNumber||'')?' · '+String(a.maskedNumber).slice(-4):''}`,accountId:a.id}]));
 const cardInfo=(r:any)=>r.paymentInstrument?{id:String(r.paymentInstrument.id),name:`${r.paymentInstrument.name}${r.paymentInstrument.lastFour?' · '+r.paymentInstrument.lastFour:''}`,instrumentId:r.paymentInstrument.id}:{id:'unassigned',name:'Unassigned card',instrumentId:'unassigned'};
 const distribution=(list:any[],info:(r:any)=>any,value:(r:any)=>number)=>{const grouped=new Map<string,any>();for(const row of list){const item=info(row),old=grouped.get(item.id)||{...item,value:0};old.value+=value(row);grouped.set(item.id,old);}return [...grouped.values()].map(row=>({...row,value:money(row.value)})).filter(row=>row.value!==0).sort((a,b)=>b.value-a.value);};
 const bills=selected.filter(r=>r.category==='CARD_PAYMENT'&&r.direction==='DEBIT');
 const billCoverage=(row:any)=>Math.min(row.amount,Math.max(0,Number(row.cardBreakdown?.covered)||0));
 const cardTotal=sum(bills,'amount'),cardCovered=money(bills.reduce((total,row)=>total+billCoverage(row),0));
 const cardReconciliation={receiptMatchedBills:bills.filter(row=>row.cardReceiptMatched).length,receiptMatchedAmount:money(bills.filter(row=>row.cardReceiptMatched).reduce((n,row)=>n+row.amount,0)),total:cardTotal,reconciled:cardCovered,unreconciled:money(cardTotal-cardCovered),percentage:cardTotal>0?money(cardCovered/cardTotal*100):null,billCount:bills.length,fullyReconciledBills:bills.filter(row=>billCoverage(row)>=row.amount).length,partiallyReconciledBills:bills.filter(row=>billCoverage(row)>0&&billCoverage(row)<row.amount).length,unreconciledBills:bills.filter(row=>billCoverage(row)===0).length,reviewNeededBills:bills.filter(row=>row.cardBreakdown?.scaled||row.cardBreakdown?.unreviewedCredits>0).length};

 const debits=selected.filter(r=>r.direction==='DEBIT'&&!r.automatic&&r.category!=='CARD_PAYMENT');
 const channels=Object.entries(SPENDING_CHANNELS).map(([id,name])=>({id,name,value:money(selected.filter(r=>r.channel===id).reduce((sum,r)=>sum+spend(r),0))}));
 const distributions={spendingByChannel:channels,accountCount:distribution(selected,r=>accountInfo.get(r.accountId),()=>1),accountVolume:distribution(selected,r=>accountInfo.get(r.accountId),r=>r.amount),billsByBank:distribution(bills,r=>accountInfo.get(r.accountId),r=>r.amount),billsByCard:distribution(bills,cardInfo,r=>r.amount),billCountsByCard:distribution(bills,cardInfo,()=>1),debitCards:distribution(debits.filter(r=>r.paymentInstrument?.kind==='DEBIT_CARD'),cardInfo,r=>r.amount)};
 const cardMonths=new Map<string,number>();
 for(const row of bills){const key=cardInfo(row).id+':'+row.date.slice(0,7);cardMonths.set(key,(cardMonths.get(key)||0)+row.amount);}
 const billCards=distributions.billsByCard.map(card=>({...card,months:months.map(m=>m.entries?money(cardMonths.get(card.id+':'+m.month)||0):null)}));
 const accountNets=new Map<string,number>(),accountHistory=new Map<number,number>();
 for(const row of rows){const net=row.direction==='CREDIT'?row.amount:-row.amount;if(row.date<from)accountHistory.set(row.accountId,(accountHistory.get(row.accountId)||0)+net);else if(row.date<=to){const key=row.accountId+':'+row.date;accountNets.set(key,(accountNets.get(key)||0)+net);}}
 const accountDaily=accounts.map(a=>{let balance=Number(a.openingBalance)+(accountHistory.get(a.id)||0);return {...accountInfo.get(a.id),values:[...daily.values()].map(d=>{if(a.openedOn&&day(a.openedOn)>d.date)return null;balance+=accountNets.get(a.id+':'+d.date)||0;return money(balance);})};});
 const monthlyRates=months.map(m=>({...m,savingsRate:m.income!=null&&m.income>0?money((Number(m.savings||0)+Number(m.investment||0))/m.income*100):null}));
 return {schemaVersion:15,automationVersion:AUTOMATION_VERSION,cardReconciliation,distributions,billCards,accountDaily,from,to,months:monthlyRates,daily:[...daily.values()],weekday,categories:categoryRows,merchants:merchantRows,recurring:recurring.slice(0,12),patterns,
  summary:{income:totalIncome,spend:totalSpend,fundingGap:money(Math.max(0,totalSpend-totalIncome)),requiresFundingReconciliation:totalSpend>totalIncome,marked:money(totalSpend-selected.reduce((n,r)=>n+unmarkedSpend(r),0)),unmarked:money(selected.reduce((n,r)=>n+unmarkedSpend(r),0)),savings:sum(months,'savings'),loan:sum(months,'loan'),change:money(selected.reduce((s,r)=>s+(r.direction==='CREDIT'?r.amount:-r.amount),0)),card:sum(months,'card'),tax:sum(months,'tax'),investment:sum(months,'investment'),unknownDebit:sum(unknown.filter(r=>r.direction==='DEBIT'),'amount'),unknownCredit:sum(unknown.filter(r=>r.direction==='CREDIT'),'amount'),unknownCount:unknown.length,transactions:selected.length,spendRatio:totalIncome>0?money(totalSpend/totalIncome*100):null,unclassifiedShare:selected.length?money(unknown.length/selected.length*100):0},
  quality:{missingMonths:months.filter(m=>!m.entries).map(m=>m.label),first:rows[0]?.date||null,last:rows.at(-1)?.date||null,undatedOpenings:accounts.filter(a=>!a.openedOn).length},
  rows:[...selected].sort((a,b)=>b.date.localeCompare(a.date)),firstDate:rows[0]?.date||null,accountCount:accounts.length};
}
