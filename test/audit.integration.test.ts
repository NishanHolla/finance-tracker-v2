import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma';
class Rollback extends Error {}
async function transactionTest(fn: (tx: any) => Promise<void>) {
  try { await prisma.$transaction(async tx => { await fn(tx); throw new Rollback(); }, { timeout: 30000 }); }
  catch (error) { if (!(error instanceof Rollback)) throw error; }
}
describe('audit persistence', () => {
  it('replaces an actual month without duplicates and retains document metadata after a job is removed', async () => {
    await transactionTest(async tx => {
      const user = await tx.user.create({data:{name:'Audit test',email:randomUUID()+'@example.invalid'}});
      const job = await tx.auditJob.create({ data: { userId:user.id, employer:'Audit regression '+randomUUID(),startDate:new Date('2026-01-01'),monthlyGross:'10000' } });
      const where={jobId_month:{jobId:job.id,month:'2026-01'}};
      await tx.auditSalaryMonth.upsert({where,create:{jobId:job.id,month:'2026-01',gross:'10000'},update:{gross:'10000'}});
      await tx.auditSalaryMonth.upsert({where,create:{jobId:job.id,month:'2026-01',gross:'12000'},update:{gross:'12000'}});
      expect(await tx.auditSalaryMonth.count({where:{jobId:job.id}})).toBe(1);
      expect((await tx.auditSalaryMonth.findUnique({where})).gross.toString()).toBe('12000');
      const document = await tx.auditDocument.create({data:{userId:user.id,filename:'test.pdf',storedName:randomUUID()+'.pdf',mimeType:'application/pdf',size:10,kind:'SALARY',jobId:job.id,month:'2026-01'}});
      await tx.auditJob.delete({where:{id:job.id}});
      expect(await tx.auditSalaryMonth.count({where:{jobId:job.id}})).toBe(0);
      expect((await tx.auditDocument.findUnique({where:{id:document.id}})).jobId).toBeNull();
    });
  },30000);
  it('stores answers with a context and audit labels without modifying financial transaction amounts', async () => {
    await transactionTest(async tx => {
      const marker=randomUUID();
      const user=await tx.user.create({data:{email:`audit-test-${marker}@example.invalid`}});
      const bank=await tx.bank.create({data:{name:'Audit '+marker}});
      const product=await tx.accountProduct.create({data:{bankId:bank.id,name:'Test bank',type:'SAVINGS'}});
      const account=await tx.financialAccount.create({data:{userId:user.id,productId:product.id,openingBalance:'100'}});
      const transaction=await tx.transaction.create({data:{accountId:account.id,amount:'10',direction:'DEBIT',timestamp:new Date()}});
      await tx.auditTransactionLabel.upsert({where:{transactionId:transaction.id},create:{transactionId:transaction.id,category:'EXPENSE'},update:{category:'EXPENSE'}});
      expect((await tx.transaction.findUnique({where:{id:transaction.id}})).amount.toString()).toBe('10');
      const answer=await tx.auditAnswer.create({data:{userId:user.id,key:'test-'+marker,context:'gap-100',answer:'Missing cash receipt'}});
      expect(answer.context).toBe('gap-100');
      await tx.transaction.delete({where:{id:transaction.id}});
      expect(await tx.auditTransactionLabel.findUnique({where:{transactionId:transaction.id}})).toBeNull();
    });
  },30000);
});
