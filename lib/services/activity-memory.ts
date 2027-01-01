import {bankActivityKey,cardActivityKey} from './reconciliation-candidates';
export async function snapshotActivity(tx:any,userId:number){
 const [bank,reports]=await Promise.all([
  tx.transaction.findMany({where:{source:'BANK_STATEMENT'},include:{tagSelection:true}}),
  tx.cardStatement.findMany({include:{lines:true}}),
 ]);
 const memories=bank.filter((r:any)=>r.userNote||r.tagSelection||r.paymentChannelOverride||r.paymentInstrumentId).map((r:any)=>({userId,key:bankActivityKey(r),accountId:r.accountId,data:{source:'BANK',userNote:r.userNote,selection:r.tagSelection?{tagId:r.tagSelection.tagId}:null,paymentChannelOverride:r.paymentChannelOverride,paymentInstrumentId:r.paymentInstrumentId}}));
 for(const report of reports)for(const line of report.lines)if(line.userNote||line.hasTagOverride)memories.push({userId,key:cardActivityKey({...line,accountId:report.accountId}),accountId:report.accountId,data:{source:'CARD',userNote:line.userNote,hasTagOverride:line.hasTagOverride,tagId:line.tagId}});
 const keys=[...bank.map((r:any)=>bankActivityKey(r)),...reports.flatMap((report:any)=>report.lines.map((line:any)=>cardActivityKey({...line,accountId:report.accountId})))];
 return {memories,keys};
}
export async function rememberActivity(tx:any,userId:number){
 const snapshot=await snapshotActivity(tx,userId),memories=snapshot.memories,keys=JSON.stringify(snapshot.keys);
 const data=JSON.stringify(memories);
 // Remove stale memory for annotations explicitly cleared since the previous import.
 await tx.$executeRaw`DELETE FROM public.activity_memories m WHERE m."userId"=${userId} AND m.key IN (SELECT jsonb_array_elements_text(${keys}::jsonb)) AND m.key NOT IN (SELECT c.key FROM jsonb_to_recordset(${data}::jsonb) AS c(key text))`;
 if(memories.length)await tx.$executeRaw`INSERT INTO public.activity_memories ("userId",key,"accountId",data,"updatedAt") SELECT ${userId},c.key,c."accountId",c.data,CURRENT_TIMESTAMP FROM jsonb_to_recordset(${data}::jsonb) AS c(key text,"accountId" int,data jsonb) JOIN public.financial_accounts a ON a.id=c."accountId" AND a."userId"=${userId} ON CONFLICT ("userId",key) DO UPDATE SET data=EXCLUDED.data,"updatedAt"=CURRENT_TIMESTAMP`;
 return memories.length;
}
export async function restoreActivity(tx:any,accountId:number,source:'BANK'|'CARD',statementId?:string,freshKeys?:string[]){
 const memories=await tx.activityMemory.findMany({where:{accountId}});if(!memories.length)return 0;
 const map=new Map(memories.map((m:any)=>[m.key,m.data]));
 const rows=source==='BANK'?await tx.transaction.findMany({where:{accountId,source:'BANK_STATEMENT',...(freshKeys?{importKey:{in:freshKeys}}:{})}}):await tx.cardStatementLine.findMany({where:{statementId,...(freshKeys?{fingerprint:{in:freshKeys}}:{})}});
 const account=await tx.financialAccount.findUnique({where:{id:accountId},select:{userId:true}});if(!account)return 0;
 const [tags,instruments]=await Promise.all([tx.tag.findMany({select:{id:true}}),tx.paymentInstrument.findMany({select:{id:true}})]);
 const tagIds=new Set(tags.map((t:any)=>t.id)),instrumentIds=new Set(instruments.map((i:any)=>i.id));
 const annotations=rows.flatMap((row:any)=>{
  const key=source==='BANK'?bankActivityKey(row):cardActivityKey({...row,accountId}),data:any=map.get(key);if(!data||data.source!==source)return [];
  const selected=data.selection?.tagId,cardTag=data.tagId;
  return [{id:row.id,note:data.userNote||null,channel:data.paymentChannelOverride||null,instrumentId:instrumentIds.has(data.paymentInstrumentId)?data.paymentInstrumentId:null,hasSelection:Boolean(data.selection)&&(selected==null||tagIds.has(selected)),tagId:source==='BANK'?selected??null:cardTag??null,hasOverride:Boolean(data.hasTagOverride)&&(cardTag==null||tagIds.has(cardTag))}];
 });
 if(!annotations.length)return 0;
 const payload=JSON.stringify(annotations),userId=account.userId;
 if(source==='BANK'){
  await tx.$executeRaw`UPDATE public.transactions t SET "userNote"=c.note,"paymentChannelOverride"=c.channel,"paymentInstrumentId"=c."instrumentId" FROM jsonb_to_recordset(${payload}::jsonb) AS c(id int,note text,channel text,"instrumentId" int) WHERE t.id=c.id AND t."accountId"=${accountId} AND EXISTS(SELECT 1 FROM public.financial_accounts a WHERE a.id=t."accountId" AND a."userId"=${userId})`;
  await tx.$executeRaw`INSERT INTO public.transaction_tag_selections ("transactionId","tagId","updatedAt") SELECT t.id,c."tagId",CURRENT_TIMESTAMP FROM jsonb_to_recordset(${payload}::jsonb) AS c(id int,"tagId" int,"hasSelection" boolean) JOIN public.transactions t ON t.id=c.id AND t."accountId"=${accountId} JOIN public.financial_accounts a ON a.id=t."accountId" AND a."userId"=${userId} LEFT JOIN public.tags tag ON tag.id=c."tagId" AND tag."userId"=${userId} WHERE c."hasSelection" AND (c."tagId" IS NULL OR tag.id IS NOT NULL) ON CONFLICT ("transactionId") DO NOTHING`;
 }else await tx.$executeRaw`UPDATE public.card_statement_lines l SET "userNote"=c.note,"hasTagOverride"=c."hasOverride","tagId"=CASE WHEN c."hasOverride" THEN c."tagId" ELSE NULL END FROM jsonb_to_recordset(${payload}::jsonb) AS c(id int,note text,"hasOverride" boolean,"tagId" int) WHERE l.id=c.id AND EXISTS(SELECT 1 FROM public.card_statements s WHERE s.id=l."statementId" AND s."accountId"=${accountId} AND s."userId"=${userId})`;
 return annotations.length;
}
