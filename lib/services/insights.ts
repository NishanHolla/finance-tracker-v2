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
 const rows=transactions.map(t=>({id:t.id,date:day(t.timestamp),amount:Number(t.amount),direction:t.direction,description:t.notes||t.merchant?.name||'',merchant:t.merchant?.name||narrationMerchant(t.notes||''),account:t.account?.nickname||t.account?.product?.name||'Bank',accountId:t.accountId,category:ledgerCategory(t),spendingCategory:t.auditLabel?.spendingCategory||t.merchant?.category?.name||'Uncategorised',automatic:Boolean(t.transferGroup)}));
 const selected=rows.filter(t=>t.date>=from&&t.date<=to), previousDays=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;
 const previousFrom=day(Date.parse(from)-previousDays*86400000),previous=rows.filter(t=>t.date>=previousFrom&&t.date<from);
 const spend=(r:any)=>r.category==='EXPENSE'&&r.direction==='DEBIT'?r.amount:r.category==='REFUND'&&r.direction==='CREDIT'?-r.amount:0;
 const income=(r:any)=>r.category==='INCOME'&&r.direction==='CREDIT'?r.amount:0;
 const monthly=new Map<string,any>(),daily=new Map<string,any>();
 for(let date=new Date(from+'T00:00:00Z');day(date)<=to;date.setUTCDate(date.getUTCDate()+1)) {
  const key=day(date),month=key.slice(0,7);
  if(!monthly.has(month))monthly.set(month,{month,label:monthLabel(month),income:0,spend:0,tax:0,card:0,investment:0,unknown:0,net:0,entries:0,categories:{} as Record<string,number>});
  daily.set(key,{date:key,spend:0,entries:0,net:0,balance:0});
 }
 const categories=new Map<string,number>(),merchants=new Map<string,{name:string,total:number,count:number}>();
 const weekday=Array.from({length:7},(_,i)=>({day:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i],total:0,days:0,average:0}));
 for(const r of selected) {
  const m=monthly.get(r.date.slice(0,7)),d=daily.get(r.date);if(!m||!d)continue;
  const expense=spend(r),net=r.direction==='CREDIT'?r.amount:-r.amount;
  m.entries++;d.entries++;m.income+=income(r);m.spend+=expense;d.spend+=expense;m.net+=net;d.net+=net;
  if(r.category==='TAX'&&r.direction==='DEBIT')m.tax+=r.amount;
  if(r.category==='CARD_PAYMENT'&&r.direction==='DEBIT')m.card+=r.amount;
  if(r.category==='INVESTMENT'&&r.direction==='DEBIT')m.investment+=r.amount;
  if(r.category==='UNCLASSIFIED'&&r.direction==='DEBIT')m.unknown+=r.amount;
  if(expense) {categories.set(r.spendingCategory,(categories.get(r.spendingCategory)||0)+expense);m.categories[r.spendingCategory]=(m.categories[r.spendingCategory]||0)+expense;const entry=merchants.get(r.merchant)||{name:r.merchant,total:0,count:0};entry.total+=expense;entry.count++;merchants.set(r.merchant,entry);weekday[(new Date(r.date+'T00:00:00Z').getUTCDay()+6)%7].total+=expense;}
 }
 let running=accounts.filter(a=>!a.openedOn||day(a.openedOn)<from).reduce((s,a)=>s+Number(a.openingBalance),0)+rows.filter(r=>r.date<from).reduce((s,r)=>s+(r.direction==='CREDIT'?r.amount:-r.amount),0);
 for(const d of daily.values()) {running+=accounts.filter(a=>a.openedOn&&day(a.openedOn)===d.date).reduce((s,a)=>s+Number(a.openingBalance),0);running+=d.net;d.balance=money(running);d.spend=money(d.spend);weekday[(new Date(d.date+'T00:00:00Z').getUTCDay()+6)%7].days++;}
 weekday.forEach(w=>{w.total=money(w.total);w.average=money(w.total/Math.max(w.days,1));});
 const months=[...monthly.values()].map(m=>({...m,income:m.entries?money(m.income):null,spend:m.entries?money(m.spend):null,tax:m.entries?money(m.tax):null,card:m.entries?money(m.card):null,investment:m.entries?money(m.investment):null,unknown:m.entries?money(m.unknown):null,net:money(m.net)}));
 const totalSpend=money(selected.reduce((s,r)=>s+spend(r),0)),oldSpend=money(previous.reduce((s,r)=>s+spend(r),0));
 const totalIncome=money(selected.reduce((s,r)=>s+income(r),0)),debits=selected.filter(r=>r.direction==='DEBIT'),unknown=selected.filter(r=>r.category==='UNCLASSIFIED');
 const groups=new Map<string,any[]>();for(const r of selected.filter(r=>r.category==='EXPENSE'&&r.direction==='DEBIT')){const group=groups.get(r.merchant)||[];group.push(r);groups.set(r.merchant,group);}
 const recurring=[...groups.entries()].flatMap(([name,group])=>{const distinct=new Set(group.map(r=>r.date.slice(0,7)));if(distinct.size<3||group.length>distinct.size+1)return[];const mid=median(group.map(r=>r.amount));if(group.some(r=>Math.abs(r.amount-mid)>mid*.2))return[];const dates=group.map(r=>Date.parse(r.date)).sort((a,b)=>a-b);const intervals=dates.slice(1).map((d,i)=>(d-dates[i])/86400000);const cadence=median(intervals);if(cadence<25||cadence>35)return[];return[{name,typical:money(mid),months:distinct.size,total:money(group.reduce((n,r)=>n+r.amount,0)),last:group.map(r=>r.date).sort().at(-1)}];}).sort((a,b)=>b.typical-a.typical);
 const categoryRows=[...categories].map(([name,value])=>({name,value:money(value)})).sort((a,b)=>b.value-a.value);
 const merchantRows=[...merchants.values()].map(m=>({...m,total:money(m.total)})).sort((a,b)=>b.total-a.total);
 const weekend=weekday.slice(5).reduce((s,w)=>s+w.total,0)/Math.max(weekday.slice(5).reduce((s,w)=>s+w.days,0),1),workday=weekday.slice(0,5).reduce((s,w)=>s+w.total,0)/Math.max(weekday.slice(0,5).reduce((s,w)=>s+w.days,0),1);
 const patterns:any[]=[];
 if(oldSpend>0)patterns.push({title:`Recorded spending ${totalSpend>=oldSpend?'rose':'fell'} ${Math.abs((totalSpend-oldSpend)/oldSpend*100).toFixed(0)}%`,detail:'Compared with the preceding equally long period. Statement coverage and classification affect this comparison.'});
 if(workday>0&&weekend>0)patterns.push({title:weekend>workday?`Weekend days cost ${(weekend/workday).toFixed(1)}× more`:`Weekdays cost ${(workday/weekend).toFixed(1)}× more`,detail:'Average classified living spend per calendar day, including days with no recorded purchases.'});
 if(categoryRows[0]&&totalSpend>0)patterns.push({title:`${categoryRows[0].name} leads at ${Math.round(categoryRows[0].value/totalSpend*100)}%`,detail:'Share of classified living spend after refunds. Card bill payments and investments are separate.'});
 const small=selected.filter(r=>r.category==='EXPENSE'&&r.amount<500);if(small.length)patterns.push({title:`${small.length} purchases below ₹500`,detail:`Together they add up to ₹${sum(small,'amount').toLocaleString('en-IN')}. Frequent small purchases can be easy to overlook.`});
 return {from,to,months,daily:[...daily.values()],weekday,categories:categoryRows,merchants:merchantRows.slice(0,12),recurring:recurring.slice(0,12),patterns,
  summary:{income:totalIncome,spend:totalSpend,change:money(selected.reduce((s,r)=>s+(r.direction==='CREDIT'?r.amount:-r.amount),0)),card:sum(months,'card'),tax:sum(months,'tax'),investment:sum(months,'investment'),unknownDebit:sum(unknown.filter(r=>r.direction==='DEBIT'),'amount'),unknownCredit:sum(unknown.filter(r=>r.direction==='CREDIT'),'amount'),unknownCount:unknown.length,transactions:selected.length,spendRatio:totalIncome>0?money(totalSpend/totalIncome*100):null,unclassifiedShare:selected.length?money(unknown.length/selected.length*100):0},
  quality:{missingMonths:months.filter(m=>!m.entries).map(m=>m.label),first:rows[0]?.date||null,last:rows.at(-1)?.date||null,undatedOpenings:accounts.filter(a=>!a.openedOn).length},
  rows:[...selected].sort((a,b)=>b.date.localeCompare(a.date)),firstDate:rows[0]?.date||null,accountCount:accounts.length};
}
