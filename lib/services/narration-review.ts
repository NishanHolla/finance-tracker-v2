import {accountId,InputError} from './ledger-movements';
import {tagsCatalog,enabledRules,changeTags} from '../tags/service';
import {groupPendingNarrations} from '../tags/review';
import {orderedRules,resolveTag} from '../tags/resolve';
import {normalizeNarration,isStandardTag,tagAcceptsDirection} from '../tags/constants';
import {resolveCardLine} from './card-breakdown';
export function reviewScope(body:any){
 const source=body?.source||'ALL';if(!['ALL','BANK','CREDIT_CARD'].includes(source))throw new InputError('Choose bank or credit-card narrations.');
 return {source,accountId:body?.accountId?accountId(body.accountId):null};
}
async function reviewRows(db:any,scope:{source:string;accountId:number|null},rules:any[]){
 const [bank,card]=await Promise.all([
  scope.source==='CREDIT_CARD'?[]:db.transaction.findMany({where:{source:'BANK_STATEMENT',status:'POSTED',...(scope.accountId?{accountId:scope.accountId}:{})},include:{tagSelection:{include:{tag:true}},auditLabel:true,account:{include:{product:true}}},orderBy:{timestamp:'asc'}}),
  scope.source==='BANK'?[]:db.cardStatementLine.findMany({where:scope.accountId?{statement:{accountId:scope.accountId}}:{},include:{tag:true,statement:{include:{account:{include:{product:true}}}}},orderBy:{timestamp:'asc'}}),
 ]);
 return [...bank.map((row:any)=>({...row,reviewSource:'BANK',accountName:row.account.nickname||row.account.product.name,effectiveTag:resolveTag(row,rules)})),...card.map((row:any)=>({...row,reviewSource:'CREDIT_CARD',accountId:row.statement.accountId,accountName:row.statement.account.nickname||row.statement.account.product.name,effectiveTag:resolveCardLine(row,rules).effectiveTag}))];
}
export async function narrationReview(db:any,userId:number,body:any={}){
 const scope=reviewScope(body),{tags}=await tagsCatalog(db,userId),rules=orderedRules(await enabledRules(db));
 const rows=await reviewRows(db,scope,rules),groups=groupPendingNarrations(rows,tags);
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
 await tagsCatalog(db,userId);
 return db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id = ${userId} FOR UPDATE`;
  const tags=(await tx.tag.findMany()).filter(isStandardTag);
  const rules=orderedRules(await enabledRules(tx)),rows=await reviewRows(tx,scope,rules);
  const group=groupPendingNarrations(rows,tags).find(g=>g.key===body.groupKey);
  if(!group)throw new InputError('This narration group changed or was classified. Refresh the review.',409);
  const tag=tags.find((t:any)=>t.id===Number(body.tagId));if(!tag||!isStandardTag(tag)||!tagAcceptsDirection(tag.kind,group.direction))throw new InputError('Choose a valid category for these entries.');
  if(body.action==='assign'){
   const entries=group.entries.slice(0,5000),ids=entries.map((row:any)=>row.id);
   const result=group.source==='BANK'?await tx.transactionTagSelection.createMany({data:ids.map((transactionId:number)=>({transactionId,tagId:tag.id})),skipDuplicates:true}):await tx.cardStatementLine.updateMany({where:{id:{in:ids},hasTagOverride:false},data:{hasTagOverride:true,tagId:tag.id}});
   return {success:true,count:result.count};
  }
  const phrase=typeof body.phrase==='string'?body.phrase.trim():'',normalized=normalizeNarration(phrase);
  if(normalized.length<3||normalized.length>300||!group.entries.some((row:any)=>normalizeNarration(row.description||row.notes||'').includes(normalized)))throw new InputError('Use a 3–300 character phrase contained in this group.');
  if(body.action==='preview'){
   const workspaceRows=await reviewRows(tx,{source:'ALL',accountId:null},rules),candidate={id:Number.MAX_SAFE_INTEGER,enabled:true,normalizedPhrase:normalized,phrase,direction:group.direction,tag,updatedAt:new Date()};
   const ordered=orderedRules([...rules,candidate]);let matches=0,affected=0,overrides=0,protectedCount=0;const examples:any[]=[];const sources={BANK:0,CREDIT_CARD:0};
   for(const row of workspaceRows){
    if(row.direction!==group.direction||!normalizeNarration(row.description||row.notes||'').includes(normalized))continue;
    matches++;sources[row.reviewSource as keyof typeof sources]++;
    if(row.effectiveTag.automatic)protectedCount++;
    else if(row.effectiveTag.hasTagOverride)overrides++;
    else if((row.reviewSource==='BANK'?resolveTag(row,ordered):resolveCardLine(row,ordered).effectiveTag).tagRuleId===candidate.id)affected++;
    if(examples.length<6)examples.push({id:`${row.reviewSource}:${row.id}`,date:new Date(row.timestamp).toISOString().slice(0,10),description:row.description||row.notes,source:row.reviewSource});
   }
   return {matches,affected,overrides,protected:protectedCount,examples,sources};
  }
  return changeTags({$transaction:(run:any)=>run(tx)},userId,{action:'saveRule',tagId:tag.id,phrase,direction:group.direction});
 },{timeout:60000,maxWait:15000});
}
