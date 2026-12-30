import {createHash} from 'node:crypto';
import {accountId,InputError,positiveMoney} from './ledger-movements';
import {normalizeStatementDate} from '../parsers/statement';
import {calculateTxnId} from '../utils/transaction-id';
import {statementPeriod,displayStatementName} from './statement-library';
import {enabledRules,changeTags} from '../tags/service';
import {isStandardTag,normalizeNarration,tagAcceptsDirection} from '../tags/constants';
import {orderedRules,resolveTag,protectedCategory} from '../tags/resolve';
import {resolveCardLine} from './card-breakdown';

export async function importCardStatement(db:any,userId:number,body:any){
 const cardId=accountId(body.accountId);
 if(!Array.isArray(body.rows)||!body.rows.length||body.rows.length>5000)throw new InputError('Review between 1 and 5,000 card entries.');
 const occurrences=new Map<string,number>();
 const entries=body.rows.map((row:any)=>{
  if(typeof row?.description!=='string'||!row.description.trim()||row.description.length>4000)throw new InputError('Each card entry needs a description up to 4,000 characters.');
  const debit=String(row.debit||'').replace(/,/g,''),credit=String(row.credit||'').replace(/,/g,'');
  for(const amount of [debit,credit])if(amount&&!/^\d{1,10}(\.\d{1,2})?$/.test(amount))throw new InputError('Use positive INR amounts with up to two decimal places.');
  if((Number(debit)>0)===(Number(credit)>0))throw new InputError('Each card entry needs exactly one debit or credit.');
  const direction=Number(debit)>0?'DEBIT':'CREDIT',amount=positiveMoney(Number(debit)>0?debit:credit),timestamp=new Date(normalizeStatementDate(row.date)+'T00:00:00Z'),description=row.description.trim();
  const base=calculateTxnId({date:timestamp,direction,amount:amount.toString(),description});
  const occurrence=(occurrences.get(base)||0)+1;occurrences.set(base,occurrence);
  return {timestamp,description,amount,direction,fingerprint:`${base}:${occurrence}`};
 });
 const unique=[...new Map(entries.map((entry:any)=>[entry.fingerprint,entry])).values()] as any[];
 const dedupeKey=createHash('sha256').update(JSON.stringify([userId,cardId,unique.map(e=>e.fingerprint).sort()])).digest('hex');
 const name=displayStatementName(body.name,'Credit-card statement');
 const period=statementPeriod(body.periodStart,body.periodEnd);
 return db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id = ${userId} FOR UPDATE`;
  const account=await tx.financialAccount.findUnique({where:{id:cardId},include:{product:true}});
  if(!account||account.product.type!=='CREDIT_CARD')throw new InputError('Choose a credit-card account in this workspace.');
  if(body.sourceStatementId){const source=await tx.uploadedStatement.findUnique({where:{id:body.sourceStatementId}});if(!source||source.kind!=='CREDIT_CARD'||source.status!=='READY'||source.accountId!==cardId)throw new InputError('Choose an original PDF linked to this credit card.');}
  const existing=await tx.cardStatement.findUnique({where:{dedupeKey}});
  if(existing){
   if(body.sourceStatementId&&!existing.sourceStatementId)await tx.cardStatement.update({where:{id:existing.id},data:{sourceStatementId:body.sourceStatementId}});
   return {statementId:existing.id,reused:true,count:0,message:'This exact set of card entries is already imported. Bank spending is unchanged.'};
  }
  const statement=await tx.cardStatement.create({data:{userId,accountId:cardId,name,dedupeKey,...period,sourceStatementId:body.sourceStatementId||null}});
  await tx.cardStatementLine.createMany({data:unique.map(entry=>({...entry,statementId:statement.id}))});
  return {statementId:statement.id,reused:false,count:unique.length,message:`Saved ${unique.length} separate card entries. Link this statement to a bank bill under Documents & statements to enrich its spending breakdown.`};
 },{timeout:30000});
}
export async function linkCardStatement(db:any,userId:number,body:any){
 if(typeof body.statementId!=='string')throw new InputError('Choose a card statement.');
 return db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id = ${userId} FOR UPDATE`;
  const statement=await tx.cardStatement.findUnique({where:{id:body.statementId},include:{lines:true}});
  if(!statement)throw new InputError('Card statement not found.',404);
  if(body.billTransactionId==null){await tx.cardStatement.update({where:{id:statement.id},data:{billTransactionId:null}});return {success:true};}
  const bill=await tx.transaction.findUnique({where:{id:accountId(body.billTransactionId)},include:{tagSelection:{include:{tag:true}},auditLabel:true,paymentInstrument:true,account:{include:{product:true}}}});
  const rules=orderedRules(await enabledRules(tx));
  if(!bill||bill.source!=='BANK_STATEMENT'||bill.status!=='POSTED'||bill.direction!=='DEBIT'||protectedCategory(bill)||resolveTag(bill,rules).category!=='CARD_PAYMENT')throw new InputError('Choose a posted bank debit classified as Spending → Card bills.');
  if(bill.paymentInstrument&&bill.paymentInstrument.accountId!==statement.accountId)throw new InputError('This bill is assigned to a different credit card. Correct the instrument first.');
  const already=await tx.cardStatement.findFirst({where:{billTransactionId:bill.id,id:{not:statement.id}}});
  if(already)throw new InputError('This bank bill already has a linked statement. Unlink it before selecting another.',409);
  const overlapping=await tx.cardStatementLine.findFirst({where:{fingerprint:{in:statement.lines.map((line:any)=>line.fingerprint)},statement:{accountId:statement.accountId,billTransactionId:{not:null},id:{not:statement.id}}}});
  if(overlapping)throw new InputError('Some card entries are already enriching another bank bill. Unlink that statement first to avoid duplicate detail.',409);
  await tx.cardStatement.update({where:{id:statement.id},data:{billTransactionId:bill.id}});
  return {success:true};
 },{timeout:30000});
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
  await changeTags({$transaction:(run:any)=>run(tx)},userId,{action:'saveRule',tagId:tag.id,phrase,direction:line.direction});
  await tx.cardStatementLine.update({where:{id:line.id},data:{tagId:null,hasTagOverride:false}});
  return {success:true};
 },{timeout:30000});
}
