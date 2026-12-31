import {enrichCardBills} from '@/lib/services/card-breakdown';
import {enabledChannelRules} from '@/lib/channels/service';
import { applyResolvedTags } from '@/lib/tags/resolve';
import { enabledRules } from '@/lib/tags/service';
import { NextResponse } from 'next/server';
import { withWorkspace } from '@/lib/workspaces/server';
import { InputError } from '@/lib/services/ledger-movements';
import { todayInIndia } from '@/lib/services/audit-report';
import { buildInsights } from '@/lib/services/insights';
export const GET=withWorkspace(async(request,_context,{prisma})=>{
 const params=new URL(request.url).searchParams;
 const selectedId=params.get('accountId')?Number(params.get('accountId')):null;
 if(selectedId!=null&&!Number.isSafeInteger(selectedId))throw new InputError('Choose a bank account in this workspace.');
 const bankTypes=['SAVINGS','CURRENT','DEBIT_CARD'] as const;
 const [accounts,transactions,examples,rules,channelRules]=await Promise.all([
  prisma.financialAccount.findMany({where:{product:{type:{in:[...bankTypes]}}},include:{product:true},orderBy:{id:'asc'}}),
  prisma.transaction.findMany({where:{...(selectedId!=null?{accountId:selectedId}:{}),account:{product:{type:{in:[...bankTypes]}}},source:'BANK_STATEMENT',status:'POSTED',currency:'INR'},include:{paymentInstrument:true,tagSelection:{include:{tag:true}},auditLabel:true,merchant:{include:{category:true}},account:{include:{product:true}}},orderBy:{timestamp:'asc'}}),
  prisma.auditDocument.findMany({where:{filename:{startsWith:'DEMO practice'}},select:{id:true,filename:true,kind:true}}),
  enabledRules(prisma),enabledChannelRules(prisma),
 ]);
 if(selectedId!=null&&!accounts.some(a=>a.id===selectedId))throw new InputError('Choose a bank account in this workspace.');
 const selected=selectedId?accounts.filter(a=>a.id===selectedId):accounts;
 const today=todayInIndia();
 const to=params.get('to')||today;
 const start=new Date(to+'T00:00:00Z');start.setUTCMonth(start.getUTCMonth()-11,1);
 const from=(params.get('range')==='all'?transactions[0]?.timestamp?.toISOString().slice(0,10):params.get('from'))||start.toISOString().slice(0,10);
 for(const value of [from,to])if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw new InputError('Choose valid calendar dates.');
 const firstRecorded=transactions[0]?.timestamp?new Date(transactions[0].timestamp).toISOString().slice(0,10):null;
 if(from>to||to>today||(Date.parse(to)-Date.parse(from)>3660*86400000&&from!==firstRecorded))throw new InputError('Choose dates ending today or earlier. Custom ranges can span up to ten years; All time includes the full recorded history.');
 const cardStatements=await prisma.cardStatement.findMany({where:{billTransactionId:{in:transactions.map(t=>t.id)}},include:{lines:{include:{tag:true}}}});
 const enriched=enrichCardBills(applyResolvedTags(transactions,rules,channelRules),cardStatements,rules);
 return NextResponse.json({...buildInsights(selected,enriched,from,to),accounts:accounts.map(a=>({id:a.id,name:(a.nickname||a.product.name)+(/\d{4}$/.test(a.maskedNumber||'')?' · '+String(a.maskedNumber).slice(-4):'')})),examples},{headers:{'Cache-Control':'no-store'}});
});
