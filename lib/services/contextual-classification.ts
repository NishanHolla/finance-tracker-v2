import {automaticTag,AUTOMATION_VERSION,type AutomaticTag} from '../tags/defaults';
import {identityText,paymentIdentity,bankDay,paise} from './payment-identity';
import {unclassified} from './reconciliation-candidates';

export function contextualClassifications(rows:any[],accounts:any[]):Map<number,AutomaticTag>{
 rows=[...rows].sort((a,b)=>bankDay(a.timestamp).localeCompare(bankDay(b.timestamp))||String(a.notes||a.description||'').localeCompare(String(b.notes||b.description||''))||paise(a.amount)-paise(b.amount));
 const updates=new Map<number,AutomaticTag>(),corporates=new Map<string,any[]>();
 for(const row of rows){
  if(!unclassified(row))continue;
  const text=row.notes||row.description||'',identity=paymentIdentity(text);
  const own=accounts.filter(account=>identity.vpas.some(vpa=>(account.identityAliases?.vpas||[]).includes(vpa)));
  if(own.length===1&&own[0].id!==row.accountId){updates.set(row.id,{kind:'TRANSFER',name:'Own-account transfer',reason:'Verified owned account VPA',version:AUTOMATION_VERSION});continue;}
  if(row.direction==='CREDIT'&&paise(row.amount)>=1000000&&!row.statementId){
   const sender=/NEFT\s+CR-[A-Z0-9]{11}-(.+?)-(?:[A-Z]{4}[A-Z0-9]{8,}|\d{10,})/i.exec(text)?.[1]||(/\b(?:NEFT|IMPS|ACH)\b/i.test(text)?/([A-Z][A-Z &.]{2,}(?:PRIVATE LIMITED|PVT\.? LTD\.?|LIMITED|\bLLP\b))/i.exec(text)?.[1]:null);
   if(/zerodha|groww|upstox|mutual.?fund|sbi.?cards|credit.?card|fd.?principal|fd.?premat/i.test(sender||''))continue;
   if(sender&&/pvt|private|limited|\bltd\b|\bllp\b/i.test(sender)&&!automaticTag(text,'CREDIT')){const key=identityText(sender),group=corporates.get(key)||[];group.push(row);corporates.set(key,group);}
  }
 }
 for(const group of corporates.values()){
  const months=[...new Map(group.map((row:any)=>[bankDay(row.timestamp).slice(0,7),row])).values()].sort((a:any,b:any)=>bankDay(a.timestamp).localeCompare(bankDay(b.timestamp)));
  if(months.length<3)continue;
  const periodic=months.slice(1).filter((row:any,index:number)=>{const gap=(Date.parse(bankDay(row.timestamp))-Date.parse(bankDay(months[index].timestamp)))/86400000;return gap>=25&&gap<=35;}).length;
  if(periodic>=2&&periodic/(months.length-1)>=.65)for(const row of group)updates.set(row.id,{kind:'INCOME',name:'Salary',reason:'Recurring five-digit corporate credit across monthly payroll dates',version:AUTOMATION_VERSION});
 }
 // Merchant credits need proof from a purchase, not just a recognisable brand.
 const capacity=new Map<number,number>();
 for(const credit of rows.filter(row=>row.direction==='CREDIT'&&unclassified(row)&&!updates.has(row.id))){
  const text=credit.notes||credit.description||'';
  if(/cashback|reward|repayment|payment.*received|conversion|principal|\bneft\b|\bift\b/i.test(text))continue;
  const merchant=automaticTag(text,'DEBIT',credit.statementId?'CARD':'BANK');if(merchant?.kind!=='SPENDING'||merchant.eventType==='REWARD_ADJUSTMENT')continue;
  const clean=(value:string)=>identityText(value).replace(/PAYU|RAZORPAY|RSP|PPSL|BANGALORE|BENGALURU|GURGAON|MUMBAI|INDIA|IND$/g,'');
  const name=clean(text);if(name.length<6)continue;
  const matches=rows.filter(debit=>{
   const gap=(Date.parse(bankDay(credit.timestamp))-Date.parse(bankDay(debit.timestamp)))/86400000;
   if(debit.accountId!==credit.accountId||debit.direction!=='DEBIT'||gap<0||gap>120||debit.transferGroup||['TRANSFER','SAVINGS','INVESTMENT'].includes(debit.effectiveTag?.category))return false;
   const candidate=clean(debit.notes||debit.description||'');
   return candidate.length>=6&&(name===candidate||name.includes(candidate)||candidate.includes(name))&&(capacity.get(debit.id)??paise(debit.amount))>=paise(credit.amount);
  });
  if(matches.length!==1)continue;
  const debit=matches[0];capacity.set(debit.id,(capacity.get(debit.id)??paise(debit.amount))-paise(credit.amount));
  updates.set(credit.id,{kind:'SPENDING',name:debit.effectiveTag?.spendingCategory||merchant.name,reason:'Unique matching merchant purchase and remaining refund capacity',eventType:'REFUND',version:AUTOMATION_VERSION});
 }
 return updates;
}
