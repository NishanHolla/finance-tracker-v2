import {describe,it,expect} from 'vitest';
import {readFile,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {prisma} from '../lib/prisma';
import {workspaceDatabase} from '../lib/workspaces/server';
import {DEFAULT_TAGS} from '../lib/tags/constants';
import {stageStatement} from '../lib/services/statement-staging';
import {importCardStatement} from '../lib/services/card-statements';
import {runReconciliation,reconciliationState} from '../lib/services/reconciliation';
import {clearImportedActivity,clearImportsConfirmation} from '../lib/workspaces/clear-imports';
import {calculateTxnId} from '../lib/utils/transaction-id';
import {bankActivityKey,cardActivityKey} from '../lib/services/reconciliation-candidates';
import {loadReplayFixture} from './fixtures/replay-load';
const corpus=process.env.FINANCE_REPLAY_CORPUS?JSON.parse(await readFile(process.env.FINANCE_REPLAY_CORPUS,'utf8')):null;
class Rollback extends Error{}
describe.skipIf(!corpus)('full private archive import and reimport',()=>{
 it('preserves all source financial fields and produces stable classifications in bank-first, card-first and shuffled order',async()=>{
  const reports:any[]=[];
  try{await prisma.$transaction(async(tx:any)=>{
   const user=await tx.user.create({data:{name:'Archive replay '+randomUUID()}});
   const root={$transaction:(callback:any)=>callback(tx)},db=workspaceDatabase(user.id,new Proxy(tx,{get(target,key){if(key==='$transaction')return (callback:any)=>callback(target);const value=target[key];return typeof value==='function'?value.bind(target):value;}}));
   const accountMap=new Map<number,number>();
   for(const original of corpus.accounts){
    const identity=corpus.sources.find((s:any)=>s.accountId===original.id&&s.identity?.ownerName)?.identity;
    const account=await db.financialAccount.create({data:{userId:user.id,productId:original.productId,nickname:original.nickname,maskedNumber:original.maskedNumber,isActive:original.isActive,ownerName:identity?.ownerName||null,openingBalance:original.openingBalance}});accountMap.set(original.id,account.id);
   }
   const tags=[...new Map([...DEFAULT_TAGS,...corpus.rules.map((r:any)=>({name:r.tag.name,kind:r.tag.kind,color:r.tag.color}))].map(t=>[t.name,t])).values()];
   await db.tag.createMany({data:tags.map(t=>({...t,userId:user.id}))});
   const savedTags=await db.tag.findMany(),tagIds=new Map(savedTags.map((t:any)=>[t.name,t.id]));
   await db.narrationTagRule.createMany({data:corpus.rules.map((r:any)=>({userId:user.id,tagId:tagIds.get(r.tag.name),phrase:r.phrase,normalizedPhrase:r.normalizedPhrase,direction:r.direction,enabled:r.enabled}))});
   const sources=corpus.sources.map((source:any,index:number)=>({...source,accountId:accountMap.get(source.accountId),id:randomUUID(),index}));
   await db.uploadedStatement.createMany({data:sources.map((s:any)=>({id:s.id,userId:user.id,accountId:s.accountId,name:'Replay source '+s.index,originalFilename:'private-source.pdf',kind:s.kind,bucket:'fixture',objectKey:user.id+'/'+s.id+'.pdf',storageOrigin:'https://fixture.invalid',size:1,sha256:s.sha256,dedupeKey:randomUUID(),status:'READY'}))});
   const expectedBank=new Map<string,string>();
   for(const s of sources.filter((s:any)=>s.kind==='BANK'))for(const row of s.rows){const direction=row.debit?'DEBIT':'CREDIT',amount=String(row.debit||row.credit),key=calculateTxnId({date:row.date,direction,amount,description:row.description});expectedBank.set(`BANK:${s.accountId}:${key}`,JSON.stringify([row.date,Number(amount),direction,row.description]));}
   const phaseOrders=[sources.filter((s:any)=>s.kind==='BANK').concat(sources.filter((s:any)=>s.kind==='CREDIT_CARD')),sources.filter((s:any)=>s.kind==='CREDIT_CARD').reverse().concat(sources.filter((s:any)=>s.kind==='BANK').reverse()),[...sources].sort((a:any,b:any)=>(a.index*37%101)-(b.index*37%101))];
   let signature:string|undefined,cardSignature:string|undefined;
   for(let phase=0;phase<phaseOrders.length;phase++){
    if(phase){await clearImportedActivity(root,user.id,clearImportsConfirmation(user.name,user.id));expect(await db.financialAccount.count()).toBe(corpus.accounts.length);expect(await db.narrationTagRule.count()).toBe(corpus.rules.length);expect(await db.uploadedStatement.count()).toBe(sources.length);}
    if(process.env.FINANCE_REPLAY_BULK==='1')await loadReplayFixture(tx,db,user.id,phaseOrders[phase]);
    else for(const [i,source] of phaseOrders[phase].entries()){
     if(source.kind==='BANK')await stageStatement(db,{accountId:source.accountId,rows:source.rows,sourceStatementId:source.id,importNow:true,deferReconciliation:true});
     else await importCardStatement(db,user.id,{accountId:source.accountId,sourceStatementId:source.id,name:'Replay source',rows:source.rows,emptyStatement:source.emptyStatement,periodStart:source.periodStart,periodEnd:source.periodEnd,deferReconciliation:true});
     if((i+1)%24===0)console.info(`Archive replay ${phase+1}/3: ${i+1}/${sources.length} sources imported`);
    }
    const result=await runReconciliation(db,user.id),state=await reconciliationState(db);
    expect(state.bank.length,'No lost or duplicated bank movements').toBe(expectedBank.size);
    for(const row of state.bank)expect(JSON.stringify([row.timestamp.toISOString().slice(0,10),Number(row.amount),row.direction,row.notes])===expectedBank.get(bankActivityKey(row)),'Original bank amount, date, direction and narration preserved').toBe(true);
    const current=JSON.stringify(state.bank.map((r:any)=>[bankActivityKey(r),r.effectiveTag.category,r.effectiveTag.tagName||null]).sort((a:any,b:any)=>a[0].localeCompare(b[0])));
    const cardCurrent=JSON.stringify(state.cards.map((r:any)=>[cardActivityKey(r),r.direction,Number(r.amount),r.effectiveTag.category,r.effectiveTag.tagName||null]).sort((a:any,b:any)=>a[0].localeCompare(b[0])));
    if(process.env.FINANCE_REPLAY_DEBUG){await writeFile(process.env.FINANCE_REPLAY_DEBUG+'-'+phase+'.json',JSON.stringify({bank:JSON.parse(current),cards:JSON.parse(cardCurrent)}),{mode:0o600});}
    if(signature)expect(current===signature,'Bank classifications independent of import order').toBe(true);else signature=current;
    if(cardSignature)expect(cardCurrent===cardSignature,'Card fields and classifications independent of import order').toBe(true);else cardSignature=cardCurrent;
    const receiptIds=state.receipts.map((r:any)=>r.cardLineId);expect(new Set(receiptIds).size).toBe(receiptIds.length);
    const repeat=await runReconciliation(db,user.id);expect(repeat.selfTransfers).toBe(0);expect(repeat.cardPayments).toBe(0);
    const report={phase:phase+1,bankFiles:sources.filter((s:any)=>s.kind==='BANK').length,cardFiles:sources.filter((s:any)=>s.kind==='CREDIT_CARD').length,bankRows:state.bank.length,cardRows:state.cards.length,selfTransferPairs:state.bank.filter((r:any)=>r.direction==='DEBIT'&&r.transferGroup).length,cardReceipts:state.receipts.length,unclassifiedBank:state.bank.filter((r:any)=>r.effectiveTag.category==='UNCLASSIFIED').length,unclassifiedCard:state.cards.filter((r:any)=>r.effectiveTag.category==='UNCLASSIFIED').length,idempotent:true,financialFieldsPreserved:true,...result};
    delete (report as any).pendingCandidates;reports.push(report);console.info('Archive replay phase complete '+JSON.stringify(report));
   }
   throw new Rollback();
  },{timeout:1800000,maxWait:15000});}catch(error){if(!(error instanceof Rollback))throw error;}
  if(process.env.FINANCE_REPLAY_REPORT)await writeFile(process.env.FINANCE_REPLAY_REPORT,JSON.stringify(reports,null,2),{mode:0o600});
 },1850000);
});
