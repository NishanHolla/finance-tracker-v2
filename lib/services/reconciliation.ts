import {randomUUID} from 'node:crypto';
import {applyResolvedTags,orderedRules} from '../tags/resolve';
import {AUTOMATION_VERSION} from '../tags/defaults';
import {resolveCardLine,isCardRepayment,statementPaymentIds} from './card-breakdown';
import {reconciliationCandidates,bankActivityKey,cardActivityKey,unclassified,type ReconciliationCandidate} from './reconciliation-candidates';
import {contextualClassifications} from './contextual-classification';
import {InputError} from './input-error';
import {bankDay,paymentIdentity} from './payment-identity';
import {applyAutomaticBatch,applyContextBatch} from './reconciliation-bulk';
import {workspaceDatabase} from '../workspaces/server';

export async function reconciliationState(db:any){
 if(!db.$workspaceId)throw new InputError('Select a workspace before reconciliation.');
 const [accounts,raw,statements,rules,decisions,receipts]=await Promise.all([
  db.financialAccount.findMany({include:{product:{include:{bank:true}}}}),
  db.transaction.findMany({where:{source:'BANK_STATEMENT',status:'POSTED',currency:'INR'},include:{tagSelection:{include:{tag:true}},auditLabel:true,paymentInstrument:true,account:{include:{product:{include:{bank:true}}}}}}),
  db.cardStatement.findMany({include:{lines:{include:{tag:true}},payments:true}}),
  db.narrationTagRule.findMany({where:{enabled:true},include:{tag:true}}),db.reconciliationDecision.findMany(),db.cardReceiptMatch.findMany(),
 ]);
 const sorted=orderedRules(rules);
 const contextualReasons=new Set(['Verified owned account VPA','Recurring five-digit corporate credit across monthly payroll dates','Unique matching merchant purchase and remaining refund capacity']);
 const freshContext=(row:any)=>contextualReasons.has(row.automation?.reason)?{...row,automation:null}:row;
 let bank=applyResolvedTags(raw.map(freshContext),sorted),cards=statements.flatMap((s:any)=>s.lines.map((line:any)=>({...resolveCardLine(freshContext(line),sorted),accountId:s.accountId,account:accounts.find((a:any)=>a.id===s.accountId),statementId:s.id,sourceStatementId:s.sourceStatementId})));
 const undone=new Set(decisions.filter((d:any)=>d.status==='UNDONE').flatMap((d:any)=>[d.evidence.leftKey,d.evidence.rightKey]));
 const bankContext=contextualClassifications(bank.filter((r:any)=>!undone.has(bankActivityKey(r))),accounts),cardContext=contextualClassifications(cards,[]);
 bank=applyResolvedTags(bank.map((r:any)=>bankContext.has(r.id)?{...r,automation:bankContext.get(r.id)}:r),sorted);
 cards=cards.map((r:any)=>cardContext.has(r.id)?{...resolveCardLine({...r,automation:cardContext.get(r.id)},sorted),accountId:r.accountId,account:r.account,statementId:r.statementId,sourceStatementId:r.sourceStatementId}:r);
 // Recompute contextual inferences from current identities, rather than freezing a
 // provisional VPA inference made before all counterpart accounts were imported.
 const contextChanges=(original:any[],inferred:Map<number,any>)=>{
  const changes=new Map<number,any>();
  for(const row of original){const next=inferred.get(row.id);if(next&&JSON.stringify(next)!==JSON.stringify(row.automation))changes.set(row.id,next);else if(!next&&contextualReasons.has(row.automation?.reason))changes.set(row.id,null);}
  return changes;
 };
 const bankChanges=contextChanges(raw,bankContext),cardChanges=contextChanges(statements.flatMap((s:any)=>s.lines),cardContext);
 const usedBank=new Set(receipts.map((r:any)=>r.bankTransactionId)),usedCard=new Set(receipts.map((r:any)=>r.cardLineId));
 const candidates=reconciliationCandidates(bank.filter((r:any)=>!usedBank.has(r.id)),cards.filter((r:any)=>!usedCard.has(r.id)),accounts);
 const decisionsByKey=new Map(decisions.map((d:any)=>[d.key,d]));
 return {accounts,bank,cards,raw,statements,rules:sorted,decisions,receipts,bankContext:bankChanges,cardContext:cardChanges,candidates:candidates.filter(candidate=>{
  const decision:any=decisionsByKey.get(candidate.key);
  return !decision||!['REJECTED','UNDONE'].includes(decision.status)&&(decision.status!=='DEFERRED'||candidate.automatic);
 }),allCandidates:candidates};
}
async function applyCandidate(tx:any,userId:number,c:ReconciliationCandidate,state:Awaited<ReturnType<typeof reconciliationState>>,status:string){
 const left=state.bank.find((r:any)=>r.id===c.leftId),right=c.type==='SELF_TRANSFER'?state.bank.find((r:any)=>r.id===c.rightId):state.cards.find((r:any)=>r.id===c.rightId);
 if(!left||!right)throw new InputError('This reconciliation changed. Refresh the queue.',409);
 const before={left:{automation:left.automation||null,transferGroup:left.transferGroup||null,paymentInstrumentId:left.paymentInstrumentId||null},right:{transferGroup:right.transferGroup||null},statementId:null as string|null};
 let assignedInstrumentId=left.paymentInstrumentId||null;
 if(c.type==='SELF_TRANSFER'){
  if((!unclassified(left)&&left.effectiveTag.category!=='TRANSFER')||(!unclassified(right)&&right.effectiveTag.category!=='TRANSFER'))throw new InputError('A transaction was classified. Refresh the queue.',409);
  const group=randomUUID();await tx.transaction.updateMany({where:{id:{in:[left.id,right.id]}},data:{transferGroup:group}});
  for(const [from,to] of [[left,right],[right,left]]){
   const vpas=paymentIdentity(from.notes||'').vpas;
   if(c.automatic&&c.reason.startsWith('Shared payment reference')&&vpas.length===1){const registered=state.accounts.find((a:any)=>a.id===to.accountId),aliases=registered?.identityAliases||{};const identityAliases={...aliases,vpas:[...new Set([...(aliases.vpas||[]),...vpas])]};await tx.financialAccount.update({where:{id:to.accountId},data:{identityAliases}});if(registered)registered.identityAliases=identityAliases;}
  }
 }else{
  if(!['UNCLASSIFIED','CARD_PAYMENT'].includes(left.effectiveTag.category))throw new InputError('This entry is no longer an unclassified debit or card bill.',409);
  if(!isCardRepayment(right.description))throw new InputError('The card credit is not a repayment.',409);
  await tx.cardReceiptMatch.create({data:{userId,bankTransactionId:left.id,cardLineId:right.id,evidence:{reason:c.reason,version:AUTOMATION_VERSION}}});
  let instrument=await tx.paymentInstrument.findFirst({where:{accountId:right.accountId,kind:'CREDIT_CARD'}});
  if(!instrument)instrument=await tx.paymentInstrument.create({data:{userId,accountId:right.accountId,kind:'CREDIT_CARD',name:right.account.nickname||right.account.product.name,lastFour:right.account.maskedNumber?.slice(-4)||null,isActive:right.account.isActive}});
  assignedInstrumentId=left.paymentInstrumentId||instrument.id;
  await tx.transaction.update({where:{id:left.id},data:{automation:{kind:'SPENDING',name:'Card bills',reason:c.reason,version:AUTOMATION_VERSION},...(!left.paymentInstrumentId?{paymentInstrumentId:instrument.id}:{})}});
  const prior=state.statements.filter((s:any)=>s.accountId===right.accountId&&s.periodEnd&&bankDay(s.periodEnd)<bankDay(right.timestamp)&&(Date.parse(bankDay(right.timestamp))-Date.parse(bankDay(s.periodEnd)))<=35*86400000).sort((a:any,b:any)=>bankDay(b.periodEnd).localeCompare(bankDay(a.periodEnd)));
  if(prior.length&&!(prior[1]&&bankDay(prior[0].periodEnd)===bankDay(prior[1].periodEnd))){
   const statement=prior[0],already=state.statements.find((s:any)=>statementPaymentIds(s).includes(left.id));
   const overlap=state.statements.some((s:any)=>s.id!==statement.id&&s.accountId===statement.accountId&&statementPaymentIds(s).length&&s.lines.some((line:any)=>statement.lines.some((other:any)=>other.fingerprint===line.fingerprint)));
   if(!already&&!overlap){
    await tx.cardStatementPayment.create({data:{userId,statementId:statement.id,billTransactionId:left.id,matchEvidence:{reason:c.reason,version:AUTOMATION_VERSION}}});
    if(!statement.billTransactionId){await tx.cardStatement.update({where:{id:statement.id},data:{billTransactionId:left.id}});statement.billTransactionId=left.id;}
    statement.payments.push({billTransactionId:left.id});
    before.statementId=statement.id;
   }
  }
 }
 const evidence=JSON.parse(JSON.stringify({...c,before,after:{paymentInstrumentId:assignedInstrumentId},version:AUTOMATION_VERSION}));
 await tx.reconciliationDecision.upsert({where:{userId_key:{userId,key:c.key}},create:{userId,key:c.key,type:c.type,status,evidence},update:{status,evidence}});
}

export async function runReconciliation(db:any,userId:number){
 db=workspaceDatabase(userId,db);
 return db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id=${userId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM public.financial_accounts WHERE "userId"=${userId} ORDER BY id FOR UPDATE`;
  let own=0,card=0,context=0,final:Awaited<ReturnType<typeof reconciliationState>>|undefined;
  for(let pass=0;pass<3;pass++){
   const state=await reconciliationState(tx);
   await applyContextBatch(tx,userId,state.bankContext,state.cardContext);
   context+=state.bankContext.size+state.cardContext.size;
   const decisions=new Map(state.decisions.map((d:any)=>[d.key,d]));
   const autos=state.candidates.filter(c=>c.automatic||(decisions.get(c.key) as any)?.status==='CONFIRMED');
   const applied=await applyAutomaticBatch(tx,userId,autos,state);own+=applied.selfTransfers;card+=applied.cardPayments;
   if(!autos.length&&!state.bankContext.size&&!state.cardContext.size){final=state;break;}
  }
  final??=await reconciliationState(tx);
  const dismissed=new Set(final.decisions.filter((d:any)=>['REJECTED','UNDONE','CONFIRMED'].includes(d.status)).map((d:any)=>d.key));
  const pendingCandidates=final.allCandidates.filter(c=>!c.automatic&&!dismissed.has(c.key)).map(c=>({key:c.key,type:c.type,leftId:c.leftId,rightId:c.rightId}));
  const result={version:AUTOMATION_VERSION,selfTransfers:own,cardPayments:card,contextualTags:context,merchantTags:[...final.bank,...final.cards].filter((r:any)=>r.effectiveTag.tagSource==='AUTOMATIC').length,pendingCandidates};
  await tx.reconciliationRun.upsert({where:{userId},create:{userId,status:'COMPLETE',result},update:{status:'COMPLETE',result,error:null}});
  return result;
 },{timeout:120000,maxWait:15000});
}

/** Import has already committed: a failed automation pass is retryable, not an import failure. */
export async function afterImportReconciliation(db:any,userId:number){
 db=workspaceDatabase(userId,db);
 try{await db.reconciliationRun.upsert({where:{userId},create:{userId,status:'PENDING'},update:{status:'PENDING',error:null}});return await runReconciliation(db,userId);}catch{
  await db.reconciliationRun.update({where:{userId},data:{status:'FAILED',error:'Automatic review is pending. Use Reconciliation → Run automatic matching to retry. The import is saved.'}}).catch(()=>{});
  return {pending:true};
 }
}

export async function reconciliationReview(db:any,userId:number,includeDeferred=false){
 db=workspaceDatabase(userId,db);
 const state=await reconciliationState(db);
 const candidates=includeDeferred?state.allCandidates.filter(c=>!state.decisions.some((d:any)=>d.key===c.key&&['REJECTED','UNDONE'].includes(d.status))):state.candidates;
 const pending=candidates.filter(c=>!c.automatic&&(unclassified(state.bank.find((r:any)=>r.id===c.leftId))||c.type==='SELF_TRANSFER'&&unclassified(state.bank.find((r:any)=>r.id===c.rightId))));
 return {version:AUTOMATION_VERSION,pending:pending.length,candidates:pending.slice(0,100),automaticCandidates:state.candidates.filter(c=>c.automatic).length,history:state.decisions.filter((d:any)=>['AUTO','CONFIRMED'].includes(d.status)).sort((a:any,b:any)=>+new Date(b.updatedAt)-+new Date(a.updatedAt)).slice(0,100),receiptCoverage:{receipts:state.cards.filter((r:any)=>r.direction==='CREDIT'&&isCardRepayment(r.description)).length,matched:state.receipts.length},run:await db.reconciliationRun.findUnique({where:{userId}})};
}

export async function changeReconciliation(db:any,userId:number,body:any){
 db=workspaceDatabase(userId,db);
 if(!['confirm','reject','later','undo'].includes(body?.action)||typeof body.key!=='string'||!/^[a-f0-9]{64}$/.test(body.key))throw new InputError('Choose a reconciliation action.');
 return db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id=${userId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM public.financial_accounts WHERE "userId"=${userId} ORDER BY id FOR UPDATE`;
  if(body.action==='undo'){
   const decision=await tx.reconciliationDecision.findUnique({where:{userId_key:{userId,key:body.key}}});
   if(!decision||!['AUTO','CONFIRMED'].includes(decision.status))throw new InputError('That match is not active.',409);
   const evidence=decision.evidence as any;
   const rows=await tx.transaction.findMany({where:{source:'BANK_STATEMENT'}}),left=rows.find((r:any)=>bankActivityKey(r)===evidence.leftKey),right=rows.find((r:any)=>bankActivityKey(r)===evidence.rightKey);
   if(left){
    if(decision.type==='SELF_TRANSFER'){
     if(!right||!left.transferGroup||left.transferGroup!==right.transferGroup)throw new InputError('The transfer changed. Refresh before undoing.',409);
     await tx.transaction.update({where:{id:left.id},data:{transferGroup:evidence.before.left.transferGroup}});
     await tx.transaction.update({where:{id:right.id},data:{transferGroup:evidence.before.right.transferGroup}});
    }else{
     await tx.cardReceiptMatch.deleteMany({where:{bankTransactionId:left.id}});
     if(evidence.before.statementId){await tx.cardStatementPayment.deleteMany({where:{statementId:evidence.before.statementId,billTransactionId:left.id}});const remaining=await tx.cardStatementPayment.findFirst({where:{statementId:evidence.before.statementId}});await tx.cardStatement.update({where:{id:evidence.before.statementId},data:{billTransactionId:remaining?.billTransactionId||null}});}
     await tx.transaction.update({where:{id:left.id},data:{automation:evidence.before.left.automation||undefined,...(left.paymentInstrumentId===evidence.after?.paymentInstrumentId?{paymentInstrumentId:evidence.before.left.paymentInstrumentId}:{})}});
     if(!evidence.before.left.automation)await tx.$executeRaw`UPDATE public.transactions t SET automation=NULL WHERE t.id=${left.id} AND EXISTS(SELECT 1 FROM public.financial_accounts a WHERE a.id=t."accountId" AND a."userId"=${userId})`;
    }
   }
   await tx.reconciliationDecision.update({where:{userId_key:{userId,key:body.key}},data:{status:'UNDONE'}});return {success:true};
  }
  const state=await reconciliationState(tx),candidate=state.allCandidates.find(c=>c.key===body.key);
  if(!candidate||!(unclassified(state.bank.find((r:any)=>r.id===candidate.leftId))||candidate.type==='SELF_TRANSFER'&&unclassified(state.bank.find((r:any)=>r.id===candidate.rightId))))throw new InputError('This candidate is no longer unclassified. Refresh the queue.',409);
  if(body.action==='confirm')await applyCandidate(tx,userId,candidate,state,'CONFIRMED');
  else await tx.reconciliationDecision.upsert({where:{userId_key:{userId,key:candidate.key}},create:{userId,key:candidate.key,type:candidate.type,status:body.action==='reject'?'REJECTED':'DEFERRED',evidence:JSON.parse(JSON.stringify(candidate))},update:{status:body.action==='reject'?'REJECTED':'DEFERRED'}});
  return {success:true};
 },{timeout:60000,maxWait:15000});
}
