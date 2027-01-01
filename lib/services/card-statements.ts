import {Prisma} from '@prisma/client';
import {cardSourceDetails} from '../parsers/card-source-details';
import {createHash} from 'node:crypto';
import {accountId,InputError} from './ledger-movements';
import {normalizeStatementDate} from '../parsers/statement';
import {calculateTxnId} from '../utils/transaction-id';
import {statementPeriod,displayStatementName} from './statement-library';
import {enabledRules,changeTagsInTransaction} from '../tags/service';
import {isStandardTag,normalizeNarration,tagAcceptsDirection} from '../tags/constants';
import {orderedRules,resolveTag,protectedCategory} from '../tags/resolve';
import {resolveCardLine} from './card-breakdown';
import {afterImportReconciliation} from './reconciliation';
import {restoreActivity} from './activity-memory';
import {workspaceDatabase} from '../workspaces/server';

export async function importCardStatement(db:any,userId:number,body:any){
 db=workspaceDatabase(userId,db);
 const cardId=accountId(body.accountId);
 const period=statementPeriod(body.periodStart,body.periodEnd);
 const empty=body.emptyStatement===true&&Array.isArray(body.rows)&&body.rows.length===0&&period.periodStart&&period.periodEnd;
 if(!Array.isArray(body.rows)||(!body.rows.length&&!empty)||body.rows.length>5000)throw new InputError('Review up to 5,000 card entries, or a confirmed zero-activity statement with its period.');
 if(body.rows.some((row:{sourceDetails?:unknown})=>row?.sourceDetails)&&!Prisma.dmmf.datamodel.models.find(model=>model.name==='CardStatementLine')?.fields.some(field=>field.name==='sourceDetails'))throw new InputError('The server is using an outdated database client. Run npm run db:generate, restart the Finance Tracker server, then retry the import.',503);
 const occurrences=new Map<string,number>();
 const entries=body.rows.map((row:any)=>{
  if(typeof row?.description!=='string'||!row.description.trim()||row.description.length>4000)throw new InputError('Each card entry needs a description up to 4,000 characters.');
  const debit=String(row.debit??'').replace(/,/g,''),credit=String(row.credit??'').replace(/,/g,'');
  for(const amount of [debit,credit])if(amount&&!/^\d{1,10}(\.\d{1,2})?$/.test(amount))throw new InputError('Use non-negative INR amounts with up to two decimal places.');
  if(Boolean(debit)===Boolean(credit))throw new InputError('Each card entry needs exactly one debit or credit.');
  const direction=debit!==''?'DEBIT':'CREDIT',amount=new Prisma.Decimal(debit!==''?debit:credit),timestamp=new Date(normalizeStatementDate(row.date)+'T00:00:00Z'),description=row.description.trim();
  const base=calculateTxnId({date:timestamp,direction,amount:amount.toString(),description});
  const occurrence=(occurrences.get(base)||0)+1;occurrences.set(base,occurrence);
  return {timestamp,description,amount,direction,fingerprint:`${base}:${occurrence}`,...(row.sourceDetails?{sourceDetails:cardSourceDetails(row.sourceDetails)}:{})};
 });
 const unique=[...new Map(entries.map((entry:any)=>[entry.fingerprint,entry])).values()] as any[];
 const dedupeKey=createHash('sha256').update(JSON.stringify([userId,cardId,unique.map(e=>e.fingerprint).sort(),...(!unique.length?[period.periodStart,period.periodEnd]:[])])).digest('hex');
 const name=displayStatementName(body.name,'Credit-card statement');
 const imported=await db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id = ${userId} FOR UPDATE`;
  const account=await tx.financialAccount.findUnique({where:{id:cardId},include:{product:true}});
  if(!account||account.product.type!=='CREDIT_CARD')throw new InputError('Choose a credit-card account in this workspace.');
  if(body.sourceStatementId){const source=await tx.uploadedStatement.findUnique({where:{id:body.sourceStatementId}});if(!source||source.kind!=='CREDIT_CARD'||source.status!=='READY'||source.accountId!==cardId)throw new InputError('Choose an original PDF linked to this credit card.');}
  const sourceOwner=body.sourceStatementId?await tx.cardStatement.findUnique({where:{sourceStatementId:body.sourceStatementId}}):null;
  const existing=await tx.cardStatement.findUnique({where:{dedupeKey}});
  if(existing&&!sourceOwner){
   if(body.sourceStatementId&&!existing.sourceStatementId)await tx.cardStatement.update({where:{id:existing.id},data:{sourceStatementId:body.sourceStatementId}});
   return {statementId:existing.id,reused:true,count:0,skipped:unique.length,message:`Imported 0 entries; skipped ${unique.length} duplicates already saved for this card. Bank spending is unchanged.`};
  }
  // Occurrence suffixes preserve distinct, identical-looking rows printed within one statement.
  // The workspace lock serialises this check and insert, including concurrent retries.
  const saved=unique.length?await tx.cardStatementLine.findMany({where:{fingerprint:{in:unique.map(entry=>entry.fingerprint)},statement:{accountId:cardId}},select:{fingerprint:true,statementId:true}}):[];
  const savedFingerprints=new Set(saved.map((entry:{fingerprint:string})=>entry.fingerprint));
  const pending=unique.filter(entry=>!savedFingerprints.has(entry.fingerprint));
  const skipped=unique.length-pending.length;
  if(!pending.length&&!empty){
   return {statementId:sourceOwner?.id||existing?.id||saved[0]?.statementId,reused:true,count:0,skipped,message:`Imported 0 entries; skipped ${skipped} duplicates already saved for this card. Bank spending is unchanged.`};
  }
  // Reuse the report for a retained PDF instead of violating its one-report constraint.
  // Appending leaves existing classifications and bill links intact.
  const statement=sourceOwner||existing||await tx.cardStatement.create({data:{userId,accountId:cardId,name,dedupeKey,...period,sourceStatementId:body.sourceStatementId||null}});
  if(pending.length)await tx.cardStatementLine.createMany({data:pending.map(entry=>({...entry,statementId:statement.id}))});
  if(tx.activityMemory&&pending.length)await restoreActivity(tx,cardId,'CARD',statement.id,pending.map(entry=>entry.fingerprint));
  return {statementId:statement.id,reused:pending.length===0,count:pending.length,skipped,message:`Imported ${pending.length} entries; skipped ${skipped} duplicates already saved for this card. Bank spending is unchanged.${pending.length?' Link or review the statement under Documents & statements to enrich its spending breakdown.':''}`};
 },{timeout:30000});
 if(db.reconciliationRun){
  if(body.deferReconciliation)await db.reconciliationRun.upsert({where:{userId},create:{userId,status:'PENDING'},update:{status:'PENDING'}}).catch(()=>{});
  else return {...imported,automation:await afterImportReconciliation(db,userId)};
 }
 return imported;
}
export async function linkCardStatement(db:any,userId:number,body:any){
 db=workspaceDatabase(userId,db);
 if(typeof body.statementId!=='string')throw new InputError('Choose a card statement.');
 const rawIds=body.billTransactionIds??(body.billTransactionId==null?[]:[body.billTransactionId]);
 if(!Array.isArray(rawIds)||rawIds.length>500)throw new InputError('Choose up to 500 bank payments.');
 const ids=[...new Set<number>(rawIds.map((id:any)=>accountId(id)))];
 return db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id = ${userId} FOR UPDATE`;
  const statement=await tx.cardStatement.findUnique({where:{id:body.statementId},include:{lines:true,account:{include:{product:true}}}});
  if(!statement)throw new InputError('Card statement not found.',404);
  const rules=orderedRules(await enabledRules(tx));
  const bills=await tx.transaction.findMany({where:{id:{in:ids}},include:{tagSelection:{include:{tag:true}},auditLabel:true,paymentInstrument:true,account:{include:{product:true}}}});
  if(bills.length!==ids.length)throw new InputError('Choose bank payments in this workspace.',404);
  for(const bill of bills){
   if(bill.source!=='BANK_STATEMENT'||bill.status!=='POSTED'||bill.direction!=='DEBIT'||!['SAVINGS','CURRENT','DEBIT_CARD'].includes(bill.account.product.type)||protectedCategory(bill)||resolveTag(bill,rules).category!=='CARD_PAYMENT')throw new InputError('Choose a posted bank debit classified as Spending → Card bills.');
   if(bill.paymentInstrument&&bill.paymentInstrument.accountId!==statement.accountId)throw new InputError('This bill is assigned to a different credit card. Correct the instrument first.');
  }
  if(ids.length){
   const already=await tx.cardStatement.findFirst({where:{id:{not:statement.id},OR:[{billTransactionId:{in:ids}},{payments:{some:{billTransactionId:{in:ids}}}}]}});
   if(already)throw new InputError('A bank payment is already linked to another statement. Unlink it first.',409);
   const overlapping=await tx.cardStatementLine.findFirst({where:{fingerprint:{in:statement.lines.map((line:any)=>line.fingerprint)},statement:{accountId:statement.accountId,id:{not:statement.id},OR:[{billTransactionId:{not:null}},{payments:{some:{}}}]}}});
   if(overlapping)throw new InputError('Some card entries are already enriching another bank bill. Unlink that statement first to avoid duplicate detail.',409);
   let instrument=await tx.paymentInstrument.findFirst({where:{accountId:statement.accountId,kind:'CREDIT_CARD'},orderBy:{id:'asc'}});
   if(!instrument)instrument=await tx.paymentInstrument.create({data:{userId,accountId:statement.accountId,kind:'CREDIT_CARD',name:statement.account.nickname||statement.account.product.name,lastFour:/\d{4}$/.test(statement.account.maskedNumber||'')?statement.account.maskedNumber.slice(-4):null,isActive:statement.account.isActive}});
   for(const bill of bills)if(!bill.paymentInstrumentId)await tx.transaction.update({where:{id:bill.id},data:{paymentInstrumentId:instrument.id}});
  }
  await tx.cardStatementPayment.deleteMany({where:{statementId:statement.id,billTransactionId:{notIn:ids}}});
  const existing=await tx.cardStatementPayment.findMany({where:{statementId:statement.id},select:{billTransactionId:true}});
  for(const id of ids)if(!existing.some((p:any)=>p.billTransactionId===id))await tx.cardStatementPayment.create({data:{userId,statementId:statement.id,billTransactionId:id}});
  await tx.cardStatement.update({where:{id:statement.id},data:{billTransactionId:ids[0]||null}});
  return {success:true,paymentCount:ids.length};
 },{timeout:60000});
}
export async function classifyCardLine(db:any,userId:number,lineId:number,body:any){
 if(body.action&&!['save','preview','inherit'].includes(body.action))throw new InputError('Choose a valid card classification action.');
 if(body.action==='preview'&&body.scope!=='NARRATION')throw new InputError('Preview is available for narration rules.');
 return db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id = ${userId} FOR UPDATE`;
  const line=await tx.cardStatementLine.findUnique({where:{id:lineId},include:{tag:true}});
  if(!line)throw new InputError('Card entry not found.',404);
  if(body.action==='inherit'){await tx.cardStatementLine.update({where:{id:line.id},data:{hasTagOverride:false,tagId:null}});return {success:true};}
  const tag=await tx.tag.findUnique({where:{id:accountId(body.tagId)}});
  if(!tag||!isStandardTag(tag)||!tagAcceptsDirection(tag.kind,line.direction))throw new InputError('Choose a valid category for this card entry.');
  if(body.scope!=='NARRATION'){await tx.cardStatementLine.update({where:{id:line.id},data:{tagId:tag.id,hasTagOverride:true}});return {success:true};}
  const phrase=typeof body.phrase==='string'?body.phrase.trim():'',normalized=normalizeNarration(phrase);
  if(normalized.length<3||normalized.length>300||!normalizeNarration(line.description).includes(normalized))throw new InputError('Use a 3–300 character phrase contained in this card entry.');
  const rules=orderedRules(await enabledRules(tx));
  if(body.action==='preview'){
   const lines=await tx.cardStatementLine.findMany({where:{direction:line.direction},include:{tag:true}});
   const matches=lines.filter((r:any)=>normalizeNarration(r.description).includes(normalized));
   const candidate={id:Number.MAX_SAFE_INTEGER,enabled:true,direction:line.direction,normalizedPhrase:normalized,phrase,tag,updatedAt:new Date()};
   const ordered=orderedRules([...rules,candidate]);
   const affected=matches.filter((r:any)=>(!r.hasTagOverride&&resolveCardLine(r,ordered).effectiveTag.tagRuleId===candidate.id)||r.id===line.id).length;
   return {matches:matches.length,affected,exceptions:matches.filter((r:any)=>r.hasTagOverride&&r.id!==line.id).length};
  }
  await changeTagsInTransaction(tx,userId,{action:'saveRule',tagId:tag.id,phrase,direction:line.direction});
  await tx.cardStatementLine.update({where:{id:line.id},data:{tagId:null,hasTagOverride:false}});
  return {success:true};
 },{timeout:30000});
}
