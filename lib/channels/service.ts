import {InputError,accountId} from '../services/ledger-movements';
import {tagCatalogRows} from '../tags/catalog';
import {narrationRows} from '../services/narration-rows';
import {enabledRules} from '../tags/service';
import {resolveTag,orderedRules} from '../tags/resolve';
import {SPENDING_CHANNELS,normalizeChannelPhrase,resolveSpendingChannel,channelRuleEligible,orderedChannelRules} from './resolve';
export async function enabledChannelRules(db:any){return db.narrationChannelRule.findMany({where:{enabled:true}});}
function values(body:any){
 if(!body||typeof body.channel!=='string'||!Object.hasOwn(SPENDING_CHANNELS,body.channel))throw new InputError('Choose a payment channel.');
 const phrase=typeof body.phrase==='string'?body.phrase.trim():'';const normalizedPhrase=normalizeChannelPhrase(phrase);
 if(normalizedPhrase.length<3||normalizedPhrase.length>300)throw new InputError('Use a narration phrase of 3–300 characters.');
 const direction=body.direction||'DEBIT';if(!['DEBIT','CREDIT','BOTH'].includes(direction))throw new InputError('Choose debit, refunds or both.');
 return {channel:body.channel,phrase,normalizedPhrase,direction,enabled:body.enabled!==false};
}
async function contextRows(db:any,userId:number){
 const [{rules:catalogRules},rows]=await Promise.all([tagCatalogRows(db,userId),narrationRows(db,userId,{source:'BANK',accountId:null})]);
 const rules=orderedRules(catalogRules);
 return rows.reverse().map(row=>({...row,effectiveTag:resolveTag(row,rules)}));
}
export async function previewChannelRule(db:any,body:any,userId:number){
 const data=values(body),[rules,rows]=await Promise.all([enabledChannelRules(db),contextRows(db,userId)]);
 const currentId=body.transactionId?accountId(body.transactionId):null;
 if(currentId&&!rows.some((r:any)=>r.id===currentId))throw new InputError('Transaction not found in this workspace.',404);
 const candidate={...data,id:Number.MAX_SAFE_INTEGER,updatedAt:new Date()};
 const merged=orderedChannelRules([...rules.filter((r:any)=>r.id!==Number(body.id)&&!(r.normalizedPhrase===data.normalizedPhrase&&r.direction===data.direction)),candidate]);
 let matches=0,affected=0,preserved=0,protectedCount=0,otherRules=0,currentWillApply=false;const examples:any[]=[];
 for(const row of rows){if((data.direction!=='BOTH'&&data.direction!==row.direction)||!normalizeChannelPhrase(row.notes||'').includes(data.normalizedPhrase))continue;matches++;
 const adjusted=currentId===row.id?{...row,paymentChannelOverride:null}:row;
 const result=resolveSpendingChannel(adjusted,merged,true);
 const protectedRow=!channelRuleEligible(row),manual=adjusted.paymentChannelOverride!=null;
 if(protectedRow)protectedCount++;else if(manual)preserved++;else if(result.channelRuleId===candidate.id){affected++;if(row.id===currentId)currentWillApply=true;}else otherRules++;
 if(examples.length<6)examples.push({id:row.id,date:row.timestamp.toISOString().slice(0,10),description:row.notes,amount:Number(row.amount),direction:row.direction,account:row.account.nickname||row.account.product.name,protected:protectedRow,manual});
 }
 return {matches,affected,preserved,protected:protectedCount,otherRules,currentWillApply,examples};
}
export async function changeChannelRules(db:any,userId:number,body:any){
 if(!body||typeof body!=='object'||Array.isArray(body))throw new InputError('Provide a channel-rule action.');
 return db.$transaction(async(tx:any)=>{
 await tx.$queryRaw`SELECT id FROM public.users WHERE id=${userId} FOR UPDATE`;
 if(body.action==='delete'){await tx.narrationChannelRule.delete({where:{id:accountId(body.id)}});return {success:true};}
 if(body.action==='toggle'){if(typeof body.enabled!=='boolean')throw new InputError('Choose enabled or disabled.');await tx.narrationChannelRule.update({where:{id:accountId(body.id)},data:{enabled:body.enabled}});return {success:true};}
 if(body.action!=='save')throw new InputError('Unknown channel-rule action.');
 const data=values(body);
 const duplicate=await tx.narrationChannelRule.findUnique({where:{userId_normalizedPhrase_direction:{userId,normalizedPhrase:data.normalizedPhrase,direction:data.direction}}});
 if(duplicate&&duplicate.id!==Number(body.id)&&duplicate.channel!==data.channel)throw new InputError('A channel rule already uses this phrase and direction. Edit it in Tags & rules → Channel rules.',409);
 if(body.transactionId){
  const raw=await tx.transaction.findUnique({where:{id:accountId(body.transactionId)},include:{tagSelection:{include:{tag:true}},auditLabel:true}});
  const current=raw&&raw.source==='BANK_STATEMENT'&&raw.status==='POSTED'?{...raw,effectiveTag:resolveTag(raw,orderedRules(await enabledRules(tx)))}:null;
  if(!current||!channelRuleEligible(current))throw new InputError('Choose an eligible bank outflow or spending refund.');
  const preview=await previewChannelRule(tx,body,userId);if(!data.enabled||!preview.currentWillApply)throw new InputError('The rule must match and take precedence for this entry. Choose a more specific phrase or use an individual correction.');
 }
 let rule;
 if(body.id)rule=await tx.narrationChannelRule.update({where:{id:accountId(body.id)},data});
 else if(duplicate)rule=await tx.narrationChannelRule.update({where:{id:duplicate.id},data});
 else rule=await tx.narrationChannelRule.create({data:{...data,userId}});
 if(body.transactionId)await tx.transaction.update({where:{id:accountId(body.transactionId)},data:{paymentChannelOverride:null}});
 return {success:true,rule};
 },{timeout:30000});
}
