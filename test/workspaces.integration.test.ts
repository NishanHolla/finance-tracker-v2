import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma';
import { workspaceDatabase, requestWorkspace, withWorkspace } from '../lib/workspaces/server';
import { auditData } from '../lib/services/audit-data';

class Rollback extends Error {}
async function fixture(check:(data:any)=>Promise<void>) {
 try {await prisma.$transaction(async tx=>{
  const a=await tx.user.create({data:{name:'Personal test',kind:'PERSONAL'}}),b=await tx.user.create({data:{name:'Business test',kind:'BUSINESS'}});
  const bank=await tx.bank.create({data:{name:'Workspace test '+randomUUID()}});
  const product=await tx.accountProduct.create({data:{bankId:bank.id,name:'Savings',type:'SAVINGS'}});
  const dbA=workspaceDatabase(a.id,tx), dbB=workspaceDatabase(b.id,tx);
  const aa=await dbA.financialAccount.create({data:{userId:b.id,productId:product.id,nickname:'Personal only',openingBalance:'100'}});
  const bb=await dbB.financialAccount.create({data:{userId:a.id,productId:product.id,nickname:'Business only',openingBalance:'500'}});
  const txnA=await dbA.transaction.create({data:{accountId:aa.id,amount:'10',direction:'DEBIT',timestamp:new Date('2026-01-05'),source:'BANK_STATEMENT'}});
  const txnB=await dbB.transaction.create({data:{accountId:bb.id,amount:'20',direction:'DEBIT',timestamp:new Date('2026-01-05'),source:'BANK_STATEMENT'}});
  await check({tx,a,b,aa,bb,dbA,dbB,txnA,txnB,product});
  throw new Rollback();
 },{timeout:30000});}catch(e){if(!(e instanceof Rollback))throw e;}
}

describe('workspace data isolation',()=>{
 it('scopes reads, counts, aggregates and mutations even when another workspace ID is supplied',async()=>fixture(async({a,b,aa,bb,dbA,dbB,txnA,txnB}:any)=>{
  expect(aa.userId).toBe(a.id);expect(bb.userId).toBe(b.id);
  expect((await dbA.financialAccount.findMany()).map((r:any)=>r.id)).toEqual([aa.id]);
  expect(await dbA.financialAccount.findUnique({where:{id:bb.id}})).toBeNull();
  expect(await dbA.transaction.count()).toBe(1);
  expect(String((await dbA.transaction.aggregate({_sum:{amount:true}}))._sum.amount)).toBe('10');
  expect((await dbA.transaction.groupBy({by:['accountId'],_sum:{amount:true}})).map((r:any)=>r.accountId)).toEqual([aa.id]);
  await expect(dbA.financialAccount.update({where:{id:bb.id},data:{nickname:'Wrong'}})).rejects.toMatchObject({code:'P2025'});
  await expect(dbA.transaction.delete({where:{id:txnB.id}})).rejects.toMatchObject({code:'P2025'});
  expect((await dbA.transaction.updateMany({data:{notes:'Personal note'}})).count).toBe(1);
  expect((await dbB.transaction.findUnique({where:{id:txnB.id}})).notes).toBeNull();
  expect((await dbA.transaction.findUnique({where:{id:txnA.id}})).notes).toBe('Personal note');
 }));
 it('rejects cross-workspace account/job/transaction references and nested writes',async()=>fixture(async({a,b,aa,bb,dbA,dbB,txnB}:any)=>{
  await expect(dbA.transaction.create({data:{accountId:bb.id,amount:'5',direction:'DEBIT',timestamp:new Date()}})).rejects.toThrow('does not belong');
  await expect(dbA.goal.create({data:{userId:a.id,accountId:bb.id,name:'Wrong',targetAmount:'100',tenureMonths:1,monthlyExpected:'100'}})).rejects.toThrow('does not belong');
  const job=await dbB.auditJob.create({data:{userId:b.id,employer:'Private business',startDate:new Date(),monthlyGross:'100'}});
  await expect(dbA.auditSalaryMonth.create({data:{jobId:job.id,month:'2026-01',gross:'100'}})).rejects.toThrow('does not belong');
  await expect(dbA.auditDocument.create({data:{userId:a.id,filename:'test.pdf',storedName:'test.pdf',mimeType:'application/pdf',size:10,kind:'SALARY',jobId:job.id}})).rejects.toThrow('does not belong');
  await expect(dbA.auditTransactionLabel.create({data:{transactionId:txnB.id,category:'EXPENSE'}})).rejects.toThrow('does not belong');
  await expect(dbA.financialAccount.update({where:{id:aa.id},data:{user:{connect:{id:b.id}}}})).rejects.toThrow('Nested');
 }));
 it('keeps quotes, opening figures, answers, documents and statement staging separate',async()=>fixture(async({a,b,aa,bb,dbA,dbB,tx}:any)=>{
  for(const [db,user,account,value] of [[dbA,a,aa,'100'],[dbB,b,bb,'900']] as any[]) {
   await db.goldRate.upsert({where:{id:1},create:{id:1,perGram:value},update:{perGram:value}});
   await db.auditProfile.upsert({where:{id:1},create:{id:1,openingCash:value},update:{openingCash:value}});
   await db.auditAnswer.upsert({where:{userId_key:{userId:user.id,key:'opening'}},create:{userId:user.id,key:'opening',context:'context',answer:value},update:{answer:value}});
   await db.statementTransaction.create({data:{userId:user.id,accountId:account.id,description:'Private '+value}});
   await db.auditDocument.create({data:{userId:user.id,filename:'Private '+value,storedName:randomUUID()+'.pdf',mimeType:'application/pdf',size:10,kind:'OTHER'}});
  }
  expect(String((await dbA.goldRate.findUnique({where:{id:1}})).perGram)).toBe('100');
  expect(String((await dbB.auditProfile.findUnique({where:{id:1}})).openingCash)).toBe('900');
  expect((await dbA.auditAnswer.findMany()).map((r:any)=>r.answer)).toEqual(['100']);
  expect(await dbA.statementTransaction.count()).toBe(1);
  const docs=await dbB.auditDocument.findMany();expect(await dbA.auditDocument.findUnique({where:{id:docs[0].id}})).toBeNull();
  const report=await auditData('2026-01-31',dbA);
  expect(report.summary.trackedCash).toBe(90);expect(report.documents.map((r:any)=>r.filename)).toEqual(['Private 100']);
  expect((await tx.auditAnswer.count({where:{userId:{in:[a.id,b.id]}}}))).toBe(2);
 }));
 it('rejects missing/invalid workspace selection rather than falling back to all data',async()=>{
  await expect(requestWorkspace(new Request('http://localhost/api/v1/accounts'))).rejects.toThrow('Select a workspace');
  await expect(requestWorkspace(new Request('http://localhost/api/v1/accounts',{headers:{'x-finance-workspace':'-1'}}))).rejects.toThrow('Select a workspace');
  const handler=withWorkspace(async()=>new Response('Should not be reached'));
  expect((await handler(new Request('http://localhost/api/v1/accounts'),{})).status).toBe(400);
 });
});
