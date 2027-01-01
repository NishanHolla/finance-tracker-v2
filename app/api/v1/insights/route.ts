import {enrichCardBills,cardPaymentInclude} from '@/lib/services/card-breakdown';
import {enabledChannelRules} from '@/lib/channels/service';
import { applyResolvedTags } from '@/lib/tags/resolve';
import { enabledRules } from '@/lib/tags/service';
import { NextResponse } from 'next/server';
import { withWorkspace } from '@/lib/workspaces/server';
import { InputError } from '@/lib/services/ledger-movements';
import { todayInIndia } from '@/lib/services/audit-report';
import {trailingPeriodStart} from '@/lib/services/insights-period';
import {buildCardInsights} from '@/lib/services/card-insights';
import { buildInsights } from '@/lib/services/insights';
export const GET=withWorkspace(async(request,_context,{prisma})=>{
 const params=new URL(request.url).searchParams;
 const mode=params.get('source')||'bank';
 if(!['bank','cards'].includes(mode))throw new InputError('Choose bank cash flows or credit-card activity.');
 const cardId=params.get('cardAccountId')?Number(params.get('cardAccountId')):null;
 if(cardId!=null&&(!Number.isSafeInteger(cardId)||cardId<1))throw new InputError('Choose a credit card in this workspace.');
 if(mode==='cards'){
  const [cards,reports,rules]=await Promise.all([
   prisma.financialAccount.findMany({where:{product:{type:'CREDIT_CARD'}},include:{product:true},orderBy:{id:'asc'}}),
   prisma.cardStatement.findMany({where:cardId?{accountId:cardId}:{},include:{lines:{include:{tag:true}},payments:true},orderBy:{periodEnd:'asc'}}),enabledRules(prisma),
  ]);
  if(cardId!=null&&!cards.some(card=>card.id===cardId))throw new InputError('Choose a credit card in this workspace.');
  const dates=reports.flatMap(report=>report.lines.map(line=>line.timestamp.toISOString().slice(0,10))).sort();
  const today=todayInIndia(),to=params.get('to')||today,start=trailingPeriodStart(to,12);
  const from=(params.get('range')==='all'?dates[0]:params.get('from'))||start;
  for(const value of [from,to])if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw new InputError('Choose valid calendar dates.');
  if(from>to||to>today||(Date.parse(to)-Date.parse(from)>3660*86400000&&from!==dates[0]))throw new InputError('Choose dates ending today or earlier.');
  return NextResponse.json({...buildCardInsights(cards.filter(card=>!cardId||card.id===cardId),reports,rules,from,to),accounts:[],cards:cards.map(card=>({id:card.id,name:card.nickname||card.product.name}))},{headers:{'Cache-Control':'no-store'}});
 }
 const selectedId=params.get('accountId')?Number(params.get('accountId')):null;
 if(selectedId!=null&&!Number.isSafeInteger(selectedId))throw new InputError('Choose a bank account in this workspace.');
 const bankTypes=['SAVINGS','CURRENT','DEBIT_CARD'] as const;
 const [accounts,transactions,examples,rules,channelRules]=await Promise.all([
  prisma.financialAccount.findMany({where:{product:{type:{in:[...bankTypes]}}},include:{product:true},orderBy:{id:'asc'}}),
  prisma.transaction.findMany({where:{...(selectedId!=null?{accountId:selectedId}:{}),account:{product:{type:{in:[...bankTypes]}}},source:'BANK_STATEMENT',status:'POSTED',currency:'INR'},include:{receiptMatch:true,paymentInstrument:true,tagSelection:{include:{tag:true}},auditLabel:true,merchant:{include:{category:true}},account:{include:{product:true}}},orderBy:{timestamp:'asc'}}),
  prisma.auditDocument.findMany({where:{filename:{startsWith:'DEMO practice'}},select:{id:true,filename:true,kind:true}}),
  enabledRules(prisma),enabledChannelRules(prisma),
 ]);
 if(selectedId!=null&&!accounts.some(a=>a.id===selectedId))throw new InputError('Choose a bank account in this workspace.');
 const selected=selectedId?accounts.filter(a=>a.id===selectedId):accounts;
 const today=todayInIndia();
 const to=params.get('to')||today;
 const start=trailingPeriodStart(to,12);
 const from=(params.get('range')==='all'?transactions[0]?.timestamp?.toISOString().slice(0,10):params.get('from'))||start;
 for(const value of [from,to])if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw new InputError('Choose valid calendar dates.');
 const firstRecorded=transactions[0]?.timestamp?new Date(transactions[0].timestamp).toISOString().slice(0,10):null;
 if(from>to||to>today||(Date.parse(to)-Date.parse(from)>3660*86400000&&from!==firstRecorded))throw new InputError('Choose dates ending today or earlier. Custom ranges can span up to ten years; All time includes the full recorded history.');
 const cardStatements=await prisma.cardStatement.findMany({where:{OR:[{billTransactionId:{in:transactions.map(t=>t.id)}},{payments:{some:{billTransactionId:{in:transactions.map(t=>t.id)}}}}]},include:{lines:{include:{tag:true}},payments:{include:cardPaymentInclude}}});
 const enriched=enrichCardBills(applyResolvedTags(transactions,rules,channelRules),cardStatements,rules);
 return NextResponse.json({...buildInsights(selected,enriched,from,to),mode:'bank',accounts:accounts.map(a=>({id:a.id,name:(a.nickname||a.product.name)+(/\d{4}$/.test(a.maskedNumber||'')?' · '+String(a.maskedNumber).slice(-4):'')})),examples},{headers:{'Cache-Control':'no-store'}});
});
