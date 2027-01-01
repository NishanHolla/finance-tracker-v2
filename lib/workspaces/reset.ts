import {InputError} from '../services/ledger-movements';

import {resetConfirmation} from './reset-confirmation';

// Keep the workspace identity and shared bank/product reference data.
export async function resetWorkspace(db:any,id:number,confirmation:unknown,removeFiles:(files:{statements:any[];documents:any[]})=>Promise<void>){
 let filesRemoved=false;
 try{return await db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id = ${id} FOR UPDATE`;
  const workspace=await tx.user.findUnique({where:{id},select:{id:true,name:true}});
  if(!workspace)throw new InputError('Workspace not found.',404);
  if(confirmation!==resetConfirmation(workspace.name,id))throw new InputError('Type the exact confirmation shown for this workspace.');
  const statements=await tx.uploadedStatement.findMany({where:{userId:id}});
  if(statements.some((row:any)=>row.status==='PENDING'&&Date.now()-new Date(row.updatedAt).getTime()<5*60*1000))throw new InputError('A file upload is still pending. Finish or resolve the upload before resetting.',409);
  const documents=await tx.auditDocument.findMany({where:{userId:id},select:{storedName:true}});
  // File deletion is idempotent. Retain database records if cleanup fails so it can be retried.
  await removeFiles({statements,documents});filesRemoved=true;
  await tx.cardStatement.deleteMany({where:{userId:id}});
  const transaction={account:{userId:id}};
  await tx.transactionTag.deleteMany({where:{OR:[{transaction},{tag:{userId:id}}]}});
  await tx.transactionTagSelection.deleteMany({where:{transaction}});
  await tx.auditTransactionLabel.deleteMany({where:{transaction}});
  await tx.transaction.deleteMany({where:transaction});
  await tx.balanceSnapshot.deleteMany({where:{account:{userId:id}}});
  await tx.holding.deleteMany({where:{account:{userId:id}}});
  await tx.auditSalaryMonth.deleteMany({where:{job:{userId:id}}});
  for(const model of ['reconciliationDecision','reconciliationRun','activityMemory','cardReceiptMatch','statementTransaction','uploadedStatement','auditDocument','auditAnswer','auditEvent','auditJob','narrationTagRule','narrationChannelRule','paymentInstrument','emi','goal','splitwiseEntry','merchant','tag','financialAccount']){
   await tx[model].deleteMany({where:{userId:id}});
  }
  await tx.auditProfile.deleteMany({where:{id}});
  await tx.goldRate.deleteMany({where:{id}});
  await tx.user.update({where:{id},data:{tagsInitialized:false}});
  return {success:true};
 },{isolationLevel:'Serializable',timeout:120000,maxWait:15000});}catch(error){
  if(filesRemoved&&!(error instanceof InputError))throw new InputError('Reset could not finish. Files may already be removed, but database changes were rolled back. Retry the reset after other imports or edits finish.',409);
  throw error;
 }
}
