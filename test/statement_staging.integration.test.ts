import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma';
import { stageStatement } from '../lib/services/statement-staging';
class Rollback extends Error {}
async function rolledBack(fn:(tx:any)=>Promise<void>){try{await prisma.$transaction(async tx=>{await fn(tx);throw new Rollback();},{timeout:30000});}catch(e){if(!(e instanceof Rollback))throw e;}}

describe('Node statement staging',()=>{
 it('uses Prisma to stage a complete reviewed batch without creating phantom bank products',async()=>{
  await rolledBack(async tx=>{
   const marker=randomUUID();const user=await tx.user.create({data:{email:`staging-${marker}@example.invalid`}});const bank=await tx.bank.create({data:{name:'Staging '+marker}});const product=await tx.accountProduct.create({data:{bankId:bank.id,name:'Savings',type:'SAVINGS'}});const account=await tx.financialAccount.create({data:{userId:user.id,productId:product.id,nickname:'Staging '+marker}});
   const db={$transaction:async(fn:any)=>fn(tx)};
   const result=await stageStatement(db,{accountId:account.id,rows:[{date:'31/01/2026',description:'Reviewed debit',debit:'100.00',credit:'',balance:'900.00'},{date:'01-Feb-2026',description:'Reviewed credit',debit:'',credit:'200.00',balance:'1100.00'}]});
   expect(result.count).toBe(2);const rows=await tx.statementTransaction.findMany({where:{accountName:account.nickname},orderBy:{id:'asc'}});expect(rows).toHaveLength(2);expect(rows[0].txnDate).toBe('2026-01-31');expect(rows[1].credit.toString()).toBe('200');
   expect(await tx.bank.count({where:{name:'Staging '+marker}})).toBe(1);expect(await tx.financialAccount.count({where:{userId:user.id}})).toBe(1);
  });
 },30000);
 it('rejects ambiguous, invalid-date and double-sided rows before any write',async()=>{
  const db={$transaction:()=>{throw new Error('Must not write');}};
  const base={accountId:1,rows:[{date:'01/01/2026',description:'Unclear',debit:'',credit:'',balance:'100'}]};
  await expect(stageStatement(db,base)).rejects.toThrow('exactly one');
  await expect(stageStatement(db,{...base,rows:[{date:'31/02/2026',description:'Invalid',debit:'10',credit:'',balance:'100'}]})).rejects.toThrow('Invalid statement date');
  await expect(stageStatement(db,{...base,rows:[{date:'01/01/2026',description:'Both',debit:'10',credit:'10',balance:'100'}]})).rejects.toThrow('exactly one');
 });
});
