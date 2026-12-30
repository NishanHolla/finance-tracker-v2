import {describe,it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {prisma} from '../lib/prisma';
import {resetWorkspace} from '../lib/workspaces/reset';
class Rollback extends Error{}
describe('workspace reset deletion and isolation',()=>{
 it('clears linked records in dependency order while preserving another workspace and shared references',async()=>{
  try{await prisma.$transaction(async tx=>{
   const a=await tx.user.create({data:{name:'Reset fixture'}}),b=await tx.user.create({data:{name:'Preserved fixture'}});
   const bank=await tx.bank.create({data:{name:'Reset test '+randomUUID()}});
   const product=await tx.accountProduct.create({data:{bankId:bank.id,name:'Savings',type:'SAVINGS'}});
   for(const user of [a,b]){
    const account=await tx.financialAccount.create({data:{userId:user.id,productId:product.id}});
    const tag=await tx.tag.create({data:{userId:user.id,name:'Food delivery'}});
    const instrument=await tx.paymentInstrument.create({data:{userId:user.id,accountId:account.id,name:'Debit card',kind:'DEBIT_CARD'}});
    const source=await tx.uploadedStatement.create({data:{userId:user.id,accountId:account.id,name:'Synthetic',originalFilename:'synthetic.pdf',kind:'BANK',bucket:'fixture',objectKey:randomUUID(),storageOrigin:'https://example.invalid',size:1,sha256:'fixture',dedupeKey:randomUUID(),status:'READY'}});
    const row=await tx.transaction.create({data:{accountId:account.id,paymentInstrumentId:instrument.id,sourceStatementId:source.id,amount:10,direction:'DEBIT',timestamp:new Date()}});
    await tx.transactionTag.create({data:{transactionId:row.id,tagId:tag.id}});
    await tx.transactionTagSelection.create({data:{transactionId:row.id,tagId:tag.id}});
    await tx.auditTransactionLabel.create({data:{transactionId:row.id,category:'EXPENSE'}});
    await tx.statementTransaction.create({data:{userId:user.id,accountId:account.id,sourceStatementId:source.id}});
    await tx.narrationTagRule.create({data:{userId:user.id,tagId:tag.id,phrase:'fixture',normalizedPhrase:'fixture'}});
    await tx.narrationChannelRule.create({data:{userId:user.id,channel:'UPI',phrase:'fixture',normalizedPhrase:'fixture'}});
    await tx.balanceSnapshot.create({data:{accountId:account.id,snapshotTime:new Date(),balance:10}});
    await tx.holding.create({data:{accountId:account.id,isin:'FIXTURE',scripName:'Synthetic holding',quantity:1}});
    const job=await tx.auditJob.create({data:{userId:user.id,employer:'Synthetic',startDate:new Date(),monthlyGross:100}});
    await tx.auditSalaryMonth.create({data:{jobId:job.id,month:'2026-01',gross:100}});
    await tx.auditDocument.create({data:{userId:user.id,jobId:job.id,filename:'synthetic.pdf',storedName:randomUUID()+'.pdf',mimeType:'application/pdf',size:1,kind:'TAX'}});
    await tx.auditAnswer.create({data:{userId:user.id,key:'fixture',context:'fixture',answer:'fixture'}});
    await tx.auditEvent.create({data:{userId:user.id,kind:'OTHER',date:new Date(),amount:10,label:'Synthetic'}});
    await tx.auditProfile.create({data:{id:user.id,openingCash:10}});
    await tx.goldRate.create({data:{id:user.id,perGram:100}});
    await tx.emi.create({data:{userId:user.id,accountId:account.id,name:'Synthetic EMI',principal:100,emiAmount:10,totalMonths:10,startDate:new Date()}});
    await tx.goal.create({data:{userId:user.id,accountId:account.id,name:'Synthetic goal',targetAmount:100,tenureMonths:10,monthlyExpected:10}});
    await tx.splitwiseEntry.create({data:{userId:user.id,personName:'Synthetic',direction:'I_OWE',amount:10}});
    await tx.merchant.create({data:{userId:user.id,name:'Synthetic'}});
   }
   const remove=vi.fn(async(_files:{statements:any[];documents:any[]})=>{});
   await resetWorkspace({$transaction:(callback:any)=>callback(tx)},a.id,'RESET Reset fixture',remove);
   expect(remove).toHaveBeenCalledOnce();expect(remove.mock.calls[0]?.[0]).toBeDefined();
   for(const model of ['financialAccount','tag','narrationTagRule','narrationChannelRule','uploadedStatement','statementTransaction','paymentInstrument','auditJob','auditDocument','auditAnswer','auditEvent','emi','goal','splitwiseEntry','merchant'] as const){
    expect(await (tx[model] as any).count({where:{userId:a.id}})).toBe(0);
    expect(await (tx[model] as any).count({where:{userId:b.id}})).toBe(1);
   }
   expect(await tx.auditProfile.findUnique({where:{id:a.id}})).toBeNull();
   expect(await tx.goldRate.findUnique({where:{id:a.id}})).toBeNull();
   expect(await tx.transaction.count({where:{account:{userId:b.id}}})).toBe(1);
   expect(await tx.user.findUnique({where:{id:a.id}})).toMatchObject({name:'Reset fixture',tagsInitialized:false});
   expect(await tx.accountProduct.findUnique({where:{id:product.id}})).not.toBeNull();
   throw new Rollback();
  },{timeout:60000});}catch(error){if(!(error instanceof Rollback))throw error;}
 },65000);
});
