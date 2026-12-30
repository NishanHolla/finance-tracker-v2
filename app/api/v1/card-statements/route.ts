import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {importCardStatement,linkCardStatement} from '@/lib/services/card-statements';
import {enabledRules} from '@/lib/tags/service';
import {orderedRules,applyResolvedTags} from '@/lib/tags/resolve';
import {cardBillBreakdown,resolveCardLine} from '@/lib/services/card-breakdown';
export const GET=withWorkspace(async(_request,_context,{prisma})=>{
 const [statements,rawBills,rules]=await Promise.all([
  prisma.cardStatement.findMany({include:{account:{include:{product:true}},lines:{include:{tag:true},orderBy:{timestamp:'asc'}}},orderBy:{createdAt:'desc'}}),
  prisma.transaction.findMany({where:{source:'BANK_STATEMENT',direction:'DEBIT',status:'POSTED'},include:{tagSelection:{include:{tag:true}},auditLabel:true,paymentInstrument:true,account:{include:{product:true}}},orderBy:{timestamp:'desc'}}),
  enabledRules(prisma),
 ]);
 const sorted=orderedRules(rules),bills=applyResolvedTags(rawBills,sorted).filter((row:any)=>row.effectiveTag.category==='CARD_PAYMENT'&&!row.effectiveTag.automatic);
 const billMap=new Map(bills.map((row:any)=>[row.id,row]));
 return NextResponse.json({statements:statements.map((statement:any)=>({...statement,accountName:statement.account.nickname||statement.account.product.name,lines:statement.lines.map((line:any)=>({...line,amount:Number(line.amount),...resolveCardLine(line,sorted).effectiveTag})),allocation:statement.billTransactionId&&billMap.has(statement.billTransactionId)?cardBillBreakdown(billMap.get(statement.billTransactionId),statement,sorted):null,linkInactive:Boolean(statement.billTransactionId&&!billMap.has(statement.billTransactionId))})),bills:bills.map((bill:any)=>({id:bill.id,date:bill.timestamp.toISOString().slice(0,10),amount:Number(bill.amount),account:bill.account.nickname||bill.account.product.name,description:bill.notes,cardAccountId:bill.paymentInstrument?.accountId||null,linkedStatementId:statements.find(s=>s.billTransactionId===bill.id)?.id||null}))},{headers:{'Cache-Control':'no-store'}});
});
export const POST=withWorkspace(async(request,_context,{id,prisma})=>NextResponse.json(await importCardStatement(prisma,id,await request.json()),{status:201}));
export const PATCH=withWorkspace(async(request,_context,{id,prisma})=>NextResponse.json(await linkCardStatement(prisma,id,await request.json())));
