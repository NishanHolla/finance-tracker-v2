import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {importCardStatement,linkCardStatement} from '@/lib/services/card-statements';
import {enabledRules} from '@/lib/tags/service';
import {orderedRules,applyResolvedTags} from '@/lib/tags/resolve';
import {enrichCardBills,resolveCardLine,cardPaymentInclude,statementPaymentIds} from '@/lib/services/card-breakdown';
export const GET=withWorkspace(async(_request,_context,{prisma})=>{
 const [statements,rawBills,rules]=await Promise.all([
  prisma.cardStatement.findMany({include:{account:{include:{product:true}},lines:{include:{tag:true},orderBy:{timestamp:'asc'}},payments:{include:cardPaymentInclude}},orderBy:{createdAt:'desc'}}),
  prisma.transaction.findMany({where:{source:'BANK_STATEMENT',direction:'DEBIT',status:'POSTED'},include:{tagSelection:{include:{tag:true}},auditLabel:true,paymentInstrument:true,account:{include:{product:true}}},orderBy:{timestamp:'desc'}}),enabledRules(prisma),
 ]);
 const sorted=orderedRules(rules),bills=applyResolvedTags(rawBills,sorted).filter((row:any)=>row.effectiveTag.category==='CARD_PAYMENT'&&!row.effectiveTag.automatic);
 const enriched=enrichCardBills(bills,statements,rules),billMap=new Map(enriched.map((row:any)=>[row.id,row]));
 return NextResponse.json({statements:statements.map((statement:any)=>{
  const ids=statementPaymentIds(statement),linked=ids.map(id=>billMap.get(id)).filter(Boolean);
  const allocations=linked.map(row=>row.cardBreakdown).filter(Boolean);
  return {...statement,paymentIds:ids,accountName:statement.account.nickname||statement.account.product.name,lines:statement.lines.map((line:any)=>({...line,amount:Number(line.amount),...resolveCardLine(line,sorted).effectiveTag})),allocation:allocations.length?{cardBreakdown:{covered:allocations.reduce((sum,row)=>sum+row.covered,0),unitemised:allocations.reduce((sum,row)=>sum+row.unitemised,0),scaled:allocations.some(row=>row.scaled),unreviewedCredits:Math.max(...allocations.map(row=>row.unreviewedCredits))}}:null,linkInactive:ids.length!==linked.length};
 }),bills:bills.map((bill:any)=>({id:bill.id,date:bill.timestamp.toISOString().slice(0,10),amount:Number(bill.amount),account:bill.account.nickname||bill.account.product.name,description:bill.notes,cardAccountId:bill.paymentInstrument?.accountId||null,linkedStatementId:statements.find(s=>statementPaymentIds(s).includes(bill.id))?.id||null}))},{headers:{'Cache-Control':'no-store'}});
});
export const POST=withWorkspace(async(request,_context,{id,prisma})=>NextResponse.json(await importCardStatement(prisma,id,await request.json()),{status:201}));
export const PATCH=withWorkspace(async(request,_context,{id,prisma})=>NextResponse.json(await linkCardStatement(prisma,id,await request.json())));
