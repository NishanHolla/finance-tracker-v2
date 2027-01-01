import {InputError} from '../services/input-error';
import {rememberActivity} from '../services/activity-memory';
import {clearImportsConfirmation} from './clear-imports-confirmation';
export {clearImportsConfirmation} from './clear-imports-confirmation';
export async function clearImportedActivity(db:any,id:number,confirmation:unknown){
 return db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id=${id} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM public.financial_accounts WHERE "userId"=${id} ORDER BY id FOR UPDATE`;
  const workspace=await tx.user.findUnique({where:{id}});
  if(!workspace||confirmation!==clearImportsConfirmation(workspace.name,id))throw new InputError('Type the exact clear-imports confirmation.');
  const pending=await tx.uploadedStatement.count({where:{userId:id,status:'PENDING'}});
  if(pending)throw new InputError('Finish or resolve pending uploads before clearing imports.',409);
  const scoped=(await import('./server')).workspaceDatabase(id,tx);
  const preserved=await rememberActivity(scoped,id);
  await tx.cardStatement.deleteMany({where:{userId:id}});
  await tx.transaction.deleteMany({where:{account:{userId:id},source:'BANK_STATEMENT'}});
  await tx.statementTransaction.deleteMany({where:{userId:id}});
  await tx.reconciliationRun.deleteMany({where:{userId:id}});
  // Retained PDFs are a library: reimport may reuse them without deleting Storage objects.
  return {success:true,preservedCorrections:preserved,originalsRetained:true,message:'Imported bank/card activity cleared. Accounts, rules, instruments, identities, original PDFs and correction memory are retained.'};
 },{timeout:120000,maxWait:15000,isolationLevel:'Serializable'});
}
