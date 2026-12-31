import {tagCatalogRows} from './catalog';
import {narrationRows} from '../services/narration-rows';
import {accountId,InputError} from '../services/ledger-movements';
import {DEFAULT_TAGS,TAG_KINDS,isStandardTag,normalizeNarration,tagAcceptsDirection} from './constants';
import {applyResolvedTags,orderedRules,resolveTag,protectedCategory} from './resolve';
export async function ensureDefaultTags(db:any,userId:number) {
 const legacy=[['Tax','TAX'],['Card bills','CARD_PAYMENT'],['Loan repayments','LOAN_PRINCIPAL']];
 const existing=await db.tag.findMany({select:{name:true,kind:true}});
 const names=new Set(existing.map((tag:any)=>tag.name));
 // Normal catalogue reads need no write transaction or workspace-wide lock.
 if(DEFAULT_TAGS.every(tag=>names.has(tag.name))&&!legacy.some(([name,kind])=>existing.some((tag:any)=>tag.name===name&&tag.kind===kind)))return;
 await db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id = ${userId} FOR UPDATE`;
  const current=await tx.tag.findMany({select:{name:true,kind:true}});
  for(const [name,kind] of legacy)if(current.some((tag:any)=>tag.name===name&&tag.kind===kind))await tx.tag.updateMany({where:{name,kind},data:{kind:'SPENDING'}});
  const currentNames=new Set(current.map((tag:any)=>tag.name));
  const missing=DEFAULT_TAGS.filter(tag=>!currentNames.has(tag.name));
  if(missing.length)await tx.tag.createMany({data:missing.map(tag=>({...tag,userId})),skipDuplicates:true});
  await tx.user.update({where:{id:userId},data:{tagsInitialized:true}});
 },{timeout:30000,maxWait:15000});
}
export async function tagsCatalog(db:any,userId:number,includeLegacy=false) {
 let {tags,rules}=await tagCatalogRows(db,userId);
 if(!DEFAULT_TAGS.every(tag=>tags.some(existing=>existing.name===tag.name&&existing.kind===tag.kind))){
  await ensureDefaultTags(db,userId);
  ({tags,rules}=await tagCatalogRows(db,userId));
 }
 return {tags:includeLegacy?tags:tags.filter(isStandardTag),rules};
}
export async function enabledRules(db:any) {return db.narrationTagRule.findMany({where:{enabled:true},include:{tag:true}});}
function tagValues(body:any) {
 const name=typeof body.name==='string'?body.name.trim():'';
 if(!name||name.length>60)throw new InputError('Enter a tag name between 1 and 60 characters.');
 if(normalizeNarration(name)==='unmarked spending')throw new InputError('Unmarked spending is the automatic bucket. Choose a different tag name.');
 if(!Object.hasOwn(TAG_KINDS,body.kind))throw new InputError('Choose how this tag affects your finances.');
 const color=body.color||'#6366f1';if(!/^#[0-9a-f]{6}$/i.test(color))throw new InputError('Choose a valid tag colour.');
 return {name,kind:body.kind,color};
}
function ruleValues(body:any) {
 const phrase=typeof body.phrase==='string'?body.phrase.trim():'';
 const normalizedPhrase=normalizeNarration(phrase);
 if(normalizedPhrase.length<3||normalizedPhrase.length>300)throw new InputError('Use a narration phrase of 3–300 characters.');
 const direction=body.direction||'BOTH';if(!['BOTH','DEBIT','CREDIT'].includes(direction))throw new InputError('Choose debit, credit or both.');
 return {phrase,normalizedPhrase,direction,enabled:body.enabled!==false};
}
async function ownedTag(db:any,id:any) {const tag=await db.tag.findUnique({where:{id:accountId(id)}});if(!tag)throw new InputError('Tag not found in this workspace.',404);return tag;}
async function ownedTransaction(db:any,id:any) {
 const row=await db.transaction.findUnique({where:{id:accountId(id)},include:{tagSelection:{include:{tag:true}},auditLabel:true,account:{include:{product:true}}}});
 if(!row||row.source!=='BANK_STATEMENT'||row.status!=='POSTED')throw new InputError('Choose a posted bank-statement transaction in this workspace.',404);
 return row;
}
function checkDirection(tag:any,direction:string) {if(direction!=='BOTH'&&!tagAcceptsDirection(tag.kind,direction))throw new InputError('This tag does not apply to that payment direction.');}
export async function previewRule(db:any,body:any,userId:number) {
 if(!body||typeof body!=='object'||Array.isArray(body))throw new InputError('Provide a narration rule.');
 const values=ruleValues(body);
 const [{tags,rules:existing},rows]=await Promise.all([tagCatalogRows(db,userId),narrationRows(db,userId,{source:'BANK',accountId:null})]);
 const tag=body.tagId?tags.find(tag=>tag.id===accountId(body.tagId)):{id:-1,name:body.tagName||'Preview tag',kind:body.kind||'SPENDING',color:'#6366f1'};
 if(!tag)throw new InputError('Tag not found in this workspace.',404);
 if(!Object.hasOwn(TAG_KINDS,tag.kind))throw new InputError('Invalid tag type.');
 checkDirection(tag,values.direction);
 rows.reverse();
 const candidate={...values,id:Number.MAX_SAFE_INTEGER,tagId:tag.id,tag,updatedAt:new Date()};
 const filtered=existing.filter((r:any)=>r.id!==Number(body.ruleId)&&!(r.normalizedPhrase===values.normalizedPhrase&&r.direction===values.direction));
 const rules=orderedRules([...filtered,candidate]);
 let matches=0,affected=0,overrides=0,protectedCount=0;const examples:any[]=[];
 for(const row of rows) {
  if((values.direction!=='BOTH'&&row.direction!==values.direction)||!tagAcceptsDirection(tag.kind,row.direction)||!normalizeNarration(row.notes||'').includes(values.normalizedPhrase))continue;
  matches++;
  const current=body.transactionId&&row.id===Number(body.transactionId)?{...row,tagSelection:null}:row;
  if(protectedCategory(row))protectedCount++;
  else if(current.tagSelection)overrides++;
  else if(resolveTag(current,rules).tagRuleId===candidate.id)affected++;
  if(examples.length<6)examples.push({id:row.id,date:row.timestamp.toISOString().slice(0,10),description:row.notes,amount:Number(row.amount),direction:row.direction,account:row.account.nickname||row.account.product.name,protected:Boolean(protectedCategory(row)),individualOverride:Boolean(current.tagSelection)});
 }
 return {matches,affected,overrides,protected:protectedCount,otherRules:matches-affected-overrides-protectedCount,examples};
}
export async function changeTags(db:any,userId:number,body:any) {
 if(!body||typeof body!=='object'||Array.isArray(body))throw new InputError('Provide a tag action.');
 return db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id = ${userId} FOR UPDATE`;
  return changeTagsInTransaction(tx,userId,body);
 },{timeout:30000});
}
// Call only after taking the workspace write lock in the surrounding transaction.
export async function changeTagsInTransaction(tx:any,userId:number,body:any) {
 if(!body||typeof body!=='object'||Array.isArray(body))throw new InputError('Provide a tag action.');
  if(['createTag','updateTag','deleteTag'].includes(body.action)||body.newTag)throw new InputError('Choose a fixed category and subcategory; custom tags are no longer supported.');
  if(body.action==='createTag')return {tag:await tx.tag.create({data:{userId,...tagValues(body)}})};
  if(body.action==='updateTag') {
   await ownedTag(tx,body.id);const values=tagValues(body);
   const incompatible=values.kind==='INCOME'?'DEBIT':['TAX','CARD_PAYMENT','LOAN_PRINCIPAL'].includes(values.kind)?'CREDIT':null;
   if(incompatible&&await tx.transactionTagSelection.count({where:{tagId:Number(body.id),transaction:{direction:incompatible}}}))throw new InputError('This meaning conflicts with existing individual tags. Create a separate tag or change those entries first.');
   return {tag:await tx.tag.update({where:{id:Number(body.id)},data:values})};
  }
  if(body.action==='deleteTag') {await ownedTag(tx,body.id);if(await tx.transactionTag.count({where:{tagId:Number(body.id)}}))throw new InputError('This tag has older linked labels. Rename it instead of deleting it.');await tx.tag.delete({where:{id:Number(body.id)}});return {success:true};}
  if(body.action==='deleteRule') {await tx.narrationTagRule.delete({where:{id:accountId(body.id)}});return {success:true};}
  if(body.action==='toggleRule') {if(typeof body.enabled!=='boolean')throw new InputError('Choose enabled or disabled.');await tx.narrationTagRule.update({where:{id:accountId(body.id)},data:{enabled:body.enabled}});return {success:true};}
  if(body.action==='assignSuggested'){
   if(!Array.isArray(body.transactionIds)||!body.transactionIds.length||body.transactionIds.length>5000)throw new InputError('Choose suggested transactions.');
   const ids=[...new Set(body.transactionIds.map((id:any)=>accountId(id)))];
   const tag=await ownedTag(tx,body.tagId);if(!isStandardTag(tag))throw new InputError('Choose a fixed subcategory.');
   const rules=orderedRules(await enabledRules(tx));let count=0;
   for(const id of ids){const row=await ownedTransaction(tx,id);if(row.tagSelection||protectedCategory(row)||resolveTag(row,rules).tagSource!=='UNMARKED')continue;checkDirection(tag,row.direction);await tx.transactionTagSelection.create({data:{transactionId:row.id,tagId:tag.id}});count++;}
   return {success:true,count};
  }
  if(['assign','clear','inherit'].includes(body.action)) {
   const row=await ownedTransaction(tx,body.transactionId);
   if(body.action==='inherit'){await tx.transactionTagSelection.deleteMany({where:{transactionId:row.id}});return {success:true};}
   if(body.action==='clear'){await tx.transactionTagSelection.upsert({where:{transactionId:row.id},create:{transactionId:row.id,tagId:null},update:{tagId:null}});return {success:true};}
  }
  if(!['assign','saveRule'].includes(body.action))throw new InputError('Unknown tag action.');
  const tag=body.newTag?await tx.tag.create({data:{userId,...tagValues(body.newTag)}}):await ownedTag(tx,body.tagId);
  if(!isStandardTag(tag))throw new InputError('Choose a current category and subcategory. Earlier custom labels remain available for review.');
  if(body.action==='assign'&&body.scope!=='NARRATION') {
   const row=await ownedTransaction(tx,body.transactionId);checkDirection(tag,row.direction);
   await tx.transactionTagSelection.upsert({where:{transactionId:row.id},create:{transactionId:row.id,tagId:tag.id},update:{tagId:tag.id}});return {success:true,tag};
  }
  const values=ruleValues(body);checkDirection(tag,values.direction);
  let current=null;if(body.transactionId) {current=await ownedTransaction(tx,body.transactionId);checkDirection(tag,current.direction);if((values.direction!=='BOTH'&&values.direction!==current.direction)||!normalizeNarration(current.notes||'').includes(values.normalizedPhrase))throw new InputError('The selected transaction must match this narration rule.');}
  const existing=await tx.narrationTagRule.findUnique({where:{userId_normalizedPhrase_direction:{userId,normalizedPhrase:values.normalizedPhrase,direction:values.direction}}});
  if(existing&&existing.id!==Number(body.id)&&existing.tagId!==tag.id)throw new InputError('A rule already uses this phrase and direction. Edit it in Tags.',409);
  let rule;
  if(body.id){await tx.narrationTagRule.findUniqueOrThrow({where:{id:accountId(body.id)}});rule=await tx.narrationTagRule.update({where:{id:Number(body.id)},data:{...values,tagId:tag.id}});}
  else if(existing)rule=await tx.narrationTagRule.update({where:{id:existing.id},data:{...values,tagId:tag.id}});
  else rule=await tx.narrationTagRule.create({data:{userId,tagId:tag.id,...values}});
  if(current)await tx.transactionTagSelection.deleteMany({where:{transactionId:current.id}});
  return {success:true,tag,rule};

}

export async function tagsOverview(db:any,userId:number) {
 const [{tags,rules},rows]=await Promise.all([tagsCatalog(db,userId,true),narrationRows(db,userId,{source:'BANK',accountId:null})]);
 const resolved=applyResolvedTags(rows,rules);
 const tagCounts=new Map<number,number>(),ruleCounts=new Map<number,number>();
 for(const row of resolved){const {tagId,tagRuleId}=row.effectiveTag;if(tagId!=null)tagCounts.set(tagId,(tagCounts.get(tagId)||0)+1);if(tagRuleId!=null)ruleCounts.set(tagRuleId,(ruleCounts.get(tagRuleId)||0)+1);}
 return {tags:tags.map(tag=>({...tag,transactions:tagCounts.get(tag.id)||0})),rules:rules.map(rule=>({...rule,transactions:ruleCounts.get(rule.id)||0})),total:rows.length};
}
