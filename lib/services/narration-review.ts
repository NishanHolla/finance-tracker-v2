import {Prisma} from '@prisma/client';
import {accountId,InputError} from './ledger-movements';
import {tagCatalogRows} from '../tags/catalog';
import {tagsCatalog,changeTagsInTransaction} from '../tags/service';
import {groupPendingNarrations} from '../tags/review';
import {orderedRules,resolveTag} from '../tags/resolve';
import {normalizeNarration,isStandardTag,tagAcceptsDirection} from '../tags/constants';
import {narrationRows} from './narration-rows';
import {resolveCardLine} from './card-breakdown';
import {excludeReconciliationRows} from './narration-reconciliation';
export function reviewScope(body:any){
 const source=body?.source||'ALL';if(!['ALL','BANK','CREDIT_CARD'].includes(source))throw new InputError('Choose bank or credit-card narrations.');
 return {source,accountId:body?.accountId?accountId(body.accountId):null};
}
export async function narrationReview(db:any,userId:number,body:any={}){
 const scope=reviewScope(body);
 if(body?.sortByAmount!=null&&typeof body.sortByAmount!=='boolean')throw new InputError('Choose whether to sort by amount.');
 const [{tags,rules:catalogRules},rawRows]=await Promise.all([tagsCatalog(db,userId),narrationRows(db,userId,scope)]);
 const rules=orderedRules(catalogRules),rows=(await excludeReconciliationRows(db,userId,rawRows)).map(row=>({...row,effectiveTag:row.reviewSource==='BANK'?resolveTag(row,rules):resolveCardLine(row,rules).effectiveTag}));
 const groups=groupPendingNarrations(rows,tags,body.sortByAmount===true);
 const skipKeys=Array.isArray(body?.skipKeys)?body.skipKeys:[];
 if(skipKeys.length>5000||skipKeys.some((key:any)=>typeof key!=='string'||key.length>500))throw new InputError('Too many skipped groups. Close and reopen the review.');
 const visible=groups.filter(g=>!skipKeys.includes(g.key));
 const counts=new Map<number,any>();
 for(const group of groups)for(const row of group.entries){const count=counts.get(row.accountId)||{accountId:row.accountId,name:row.accountName,source:row.reviewSource,entries:0};count.entries++;counts.set(row.accountId,count);}
 return {tags,totalGroups:groups.length,remainingGroups:visible.length,totalEntries:groups.reduce((n,g)=>n+g.count,0),accounts:[...counts.values()],groups:visible.slice(0,100).map(({entries,...group})=>group)};
}
export async function changeNarrationReview(db:any,userId:number,body:any){
 if(!['assign','preview','rule'].includes(body?.action))throw new InputError('Choose a review action.');
 const scope=reviewScope(body);
 // Previews are read-only and must not queue behind workspace writes.
 const execute=async(tx:any)=>{
  const [{tags,rules:catalogRules},rawRows]=await Promise.all([tagCatalogRows(tx,userId),narrationRows(tx,userId,body.action==='preview'?{source:'ALL',accountId:null}:scope)]);
  const rules=orderedRules(catalogRules);
  const workspaceRows=rawRows.map(row=>({...row,effectiveTag:row.reviewSource==='BANK'?resolveTag(row,rules):resolveCardLine(row,rules).effectiveTag}));
  const rows=(await excludeReconciliationRows(tx,userId,workspaceRows)).filter(row=>(scope.source==='ALL'||scope.source===row.reviewSource)&&(!scope.accountId||row.accountId===scope.accountId));
  const group=groupPendingNarrations(rows,tags).find(g=>g.key===body.groupKey);
  if(!group)throw new InputError('This narration group changed or was classified. Refresh the review.',409);
  const tag=tags.find((t:any)=>t.id===Number(body.tagId));if(!tag||!isStandardTag(tag)||!tagAcceptsDirection(tag.kind,group.direction))throw new InputError('Choose a valid category for these entries.');
  if(body.action==='assign'){
   const entries=group.entries.slice(0,5000),ids=entries.map((row:any)=>row.id);
   const result=group.source==='BANK'?{count:await tx.$executeRaw(Prisma.sql`
    INSERT INTO public.transaction_tag_selections ("transactionId","tagId","updatedAt")
    SELECT t.id,tag.id,(CURRENT_TIMESTAMP AT TIME ZONE 'UTC') FROM public.transactions t
    JOIN public.financial_accounts a ON a.id=t."accountId" AND a."userId"=${userId}
    JOIN public.tags tag ON tag.id=${tag.id} AND tag."userId"=${userId}
    WHERE t.id IN (${Prisma.join(ids)}) AND t.source='BANK_STATEMENT' AND t.status='POSTED'
    ON CONFLICT ("transactionId") DO NOTHING
   `)}:await tx.cardStatementLine.updateMany({where:{id:{in:ids},hasTagOverride:false},data:{hasTagOverride:true,tagId:tag.id}});
   return {success:true,count:result.count};
  }
  const phrase=typeof body.phrase==='string'?body.phrase.trim():'',normalized=normalizeNarration(phrase);
  if(normalized.length<3||normalized.length>300||!group.entries.some((row:any)=>normalizeNarration(row.description||row.notes||'').includes(normalized)))throw new InputError('Use a 3–300 character phrase contained in this group.');
  if(body.action==='preview'){
   const candidate={id:Number.MAX_SAFE_INTEGER,enabled:true,normalizedPhrase:normalized,phrase,direction:group.direction,tag,updatedAt:new Date()};
   const ordered=orderedRules([...rules,candidate]);let matches=0,affected=0,overrides=0,protectedCount=0;const examples:any[]=[];const sources={BANK:0,CREDIT_CARD:0};
   for(const row of workspaceRows){
    if(row.direction!==group.direction||!normalizeNarration(row.description||row.notes||'').includes(normalized))continue;
    matches++;sources[row.reviewSource as keyof typeof sources]++;
    if(row.effectiveTag.automatic)protectedCount++;
    else if(row.effectiveTag.hasTagOverride)overrides++;
    else if((row.reviewSource==='BANK'?resolveTag(row,ordered):resolveCardLine(row,ordered).effectiveTag).tagRuleId===candidate.id)affected++;
    if(examples.length<6)examples.push({id:`${row.reviewSource}:${row.id}`,date:new Date(row.timestamp).toISOString().slice(0,10),description:row.description||row.notes,source:row.reviewSource,direction:row.direction});
   }
   return {matches,affected,overrides,protected:protectedCount,examples,sources};
  }
  return changeTagsInTransaction(tx,userId,{action:'saveRule',tagId:tag.id,phrase,direction:group.direction});
 };
 if(body.action==='preview')return execute(db);
 return db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id = ${userId} FOR UPDATE`;
  return execute(tx);
 },{timeout:60000,maxWait:15000});
}
