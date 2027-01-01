import {createHash} from 'node:crypto';
import {calculateTxnId} from '../../lib/utils/transaction-id';
import {normalizeStatementDate} from '../../lib/parsers/statement';
import {restoreActivity} from '../../lib/services/activity-memory';
/** Bulk fixture preparation for repeated ordering checks; normal services have separate integration coverage. */
export async function loadReplayFixture(tx:any,db:any,userId:number,sources:any[]){
 const bank:any[]=[],staged:any[]=[],reports:any[]=[],cards:any[]=[],seen=new Set<string>();
 for(const source of sources){
  if(source.kind==='BANK')for(const row of source.rows){
   const direction=row.debit?'DEBIT':'CREDIT',amount=String(row.debit||row.credit),timestamp=new Date(normalizeStatementDate(row.date)+'T00:00:00Z'),importKey=calculateTxnId({date:timestamp,direction,amount,description:row.description});
   bank.push({accountId:source.accountId,timestamp,amount,direction,notes:row.description,importKey,referenceId:importKey,source:'BANK_STATEMENT',status:'POSTED',currency:'INR',sourceStatementId:source.id,...(row.sourceEvidence?{sourceEvidence:row.sourceEvidence}:{})});
   staged.push({userId,accountId:source.accountId,txnDate:row.date,description:row.description,debit:row.debit||null,credit:row.credit||null,balance:row.balance||null,sourceStatementId:source.id,...(row.sourceEvidence?{sourceEvidence:row.sourceEvidence}:{})});
  }else{
   const occurrences=new Map<string,number>();
   const entries=source.rows.map((row:any)=>{
    const direction=row.debit!==''?'DEBIT':'CREDIT',amount=String(row.debit!==''?row.debit:row.credit),timestamp=new Date(normalizeStatementDate(row.date)+'T00:00:00Z');
    const base=calculateTxnId({date:timestamp,direction,amount,description:row.description}),occurrence=(occurrences.get(base)||0)+1;occurrences.set(base,occurrence);
    return {direction,amount,timestamp,description:row.description,fingerprint:base+':'+occurrence,...(row.sourceDetails?{sourceDetails:row.sourceDetails}:{})};
   });
   const pending=entries.filter((entry:any)=>{const key=source.accountId+':'+entry.fingerprint;if(seen.has(key))return false;seen.add(key);return true;});
   if(!pending.length&&!source.emptyStatement)continue;
   const periodStart=source.periodStart?new Date(source.periodStart+'T00:00:00Z'):null,periodEnd=source.periodEnd?new Date(source.periodEnd+'T00:00:00Z'):null;
   reports.push({id:source.id,userId,accountId:source.accountId,name:'Replay source',sourceStatementId:source.id,dedupeKey:createHash('sha256').update(JSON.stringify([userId,source.accountId,entries.map((e:any)=>e.fingerprint).sort(),...(!entries.length?[periodStart,periodEnd]:[])])).digest('hex'),periodStart,periodEnd});
   cards.push(...pending.map((entry:any)=>({...entry,statementId:source.id})));
  }
 }
 if(bank.length)await tx.transaction.createMany({data:bank,skipDuplicates:true});
 if(staged.length)await tx.statementTransaction.createMany({data:staged});
 if(reports.length)await tx.cardStatement.createMany({data:reports});
 if(cards.length)await tx.cardStatementLine.createMany({data:cards});
 const memory=await db.activityMemory.findMany();
 for(const accountId of new Set<number>(memory.filter((m:any)=>m.data.source==='BANK').map((m:any)=>m.accountId)))await restoreActivity(db,accountId,'BANK');
 for(const report of reports)if(memory.some((m:any)=>m.accountId===report.accountId&&m.data.source==='CARD'))await restoreActivity(db,report.accountId,'CARD',report.id);
}
