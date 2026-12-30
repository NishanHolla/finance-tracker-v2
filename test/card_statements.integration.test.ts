import {describe,it,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {prisma} from '../lib/prisma';
import {workspaceDatabase} from '../lib/workspaces/server';
import {importCardStatement,linkCardStatement,classifyCardLine} from '../lib/services/card-statements';
import {enrichCardBills} from '../lib/services/card-breakdown';
import {applyResolvedTags} from '../lib/tags/resolve';
import {resetWorkspace} from '../lib/workspaces/reset';
class Rollback extends Error{}
describe('separate card statement storage and bill enrichment',()=>{
 it('isolates workspaces, deduplicates imports, guards overlapping links and leaves the cash ledger unchanged',async()=>{
  try{await prisma.$transaction(async tx=>{
   const a=await tx.user.create({data:{name:'Card detail fixture'}}),b=await tx.user.create({data:{name:'Unrelated fixture'}});
   const bank=await tx.bank.create({data:{name:'Card fixture '+randomUUID()}});
   const bankProduct=await tx.accountProduct.create({data:{bankId:bank.id,name:'Synthetic bank',type:'SAVINGS'}}),cardProduct=await tx.accountProduct.create({data:{bankId:bank.id,name:'Synthetic card',type:'CREDIT_CARD'}});
   const account=await tx.financialAccount.create({data:{userId:a.id,productId:bankProduct.id,openingBalance:20000}}),card=await tx.financialAccount.create({data:{userId:a.id,productId:cardProduct.id}}),otherCard=await tx.financialAccount.create({data:{userId:b.id,productId:cardProduct.id}});
   const billTag=await tx.tag.create({data:{userId:a.id,name:'Card bills',kind:'SPENDING'}}),food=await tx.tag.create({data:{userId:a.id,name:'Groceries',kind:'SPENDING'}});
   const bill=await tx.transaction.create({data:{accountId:account.id,amount:10000,direction:'DEBIT',timestamp:new Date('2026-02-15'),source:'BANK_STATEMENT'}});
   const bill2=await tx.transaction.create({data:{accountId:account.id,amount:5000,direction:'DEBIT',timestamp:new Date('2026-03-15'),source:'BANK_STATEMENT'}});
   await tx.transactionTagSelection.createMany({data:[{transactionId:bill.id,tagId:billTag.id},{transactionId:bill2.id,tagId:billTag.id}]});
   const wrap=(id:number)=>workspaceDatabase(id,new Proxy(tx,{get(target,key){if(key==='$transaction')return (run:any)=>run(target);const value=(target as any)[key];return typeof value==='function'?value.bind(target):value;}}));
   const db=wrap(a.id),other=wrap(b.id);
   const rows=[{date:'2026-01-01',description:'Synthetic merchant',debit:'3000',credit:''},{date:'2026-01-02',description:'Another synthetic merchant',debit:'4000',credit:''}];
   const imported=await importCardStatement(db,a.id,{accountId:card.id,rows});
   expect(imported.count).toBe(2);expect((await importCardStatement(db,a.id,{accountId:card.id,rows})).reused).toBe(true);
   expect(await tx.transaction.count({where:{accountId:account.id}})).toBe(2);
   expect(await other.cardStatement.findUnique({where:{id:imported.statementId}})).toBeNull();
   await expect(importCardStatement(db,a.id,{accountId:otherCard.id,rows})).rejects.toThrow('credit-card account');
   await expect(other.cardStatementLine.create({data:{statementId:imported.statementId,timestamp:new Date(),description:'Invalid link',amount:1,direction:'DEBIT',fingerprint:'invalid'}})).rejects.toThrow('does not belong');
   const lines=await db.cardStatementLine.findMany({where:{statementId:imported.statementId}});
   await classifyCardLine(db,a.id,lines[0].id,{tagId:food.id});
   await expect(linkCardStatement(other,b.id,{statementId:imported.statementId,billTransactionId:bill.id})).rejects.toThrow('not found');
   await linkCardStatement(db,a.id,{statementId:imported.statementId,billTransactionId:bill.id});
   const overlap=await importCardStatement(db,a.id,{accountId:card.id,rows:[rows[0]]});
   await expect(linkCardStatement(db,a.id,{statementId:overlap.statementId,billTransactionId:bill2.id})).rejects.toThrow('already enriching');
   const saved=await db.cardStatement.findUnique({where:{id:imported.statementId},include:{lines:{include:{tag:true}}}});
   const raw=await db.transaction.findUnique({where:{id:bill.id},include:{tagSelection:{include:{tag:true}}}});
   const enriched=enrichCardBills(applyResolvedTags([raw],[]),[saved],[])[0];
   expect(enriched.cardBreakdown).toMatchObject({covered:7000,unitemised:3000});
   expect(enriched.spendingParts.find((part:any)=>part.category==='Groceries')?.amount).toBe(3000);
   expect(Number((await tx.financialAccount.findUnique({where:{id:account.id}}))?.openingBalance)).toBe(20000);
   const repeated=await importCardStatement(db,a.id,{accountId:card.id,rows:[rows[0],rows[0]]});
   expect(repeated.count).toBe(2);
   await linkCardStatement(db,a.id,{statementId:imported.statementId,billTransactionId:null});
   expect((await db.cardStatement.findUnique({where:{id:imported.statementId}}))?.billTransactionId).toBeNull();
   await resetWorkspace({$transaction:(run:any)=>run(tx)},a.id,'RESET Card detail fixture',async()=>{});
   expect(await tx.cardStatement.count({where:{userId:a.id}})).toBe(0);
   expect(await tx.cardStatementLine.count({where:{statement:{userId:a.id}}})).toBe(0);
   expect(await tx.financialAccount.findUnique({where:{id:otherCard.id}})).not.toBeNull();
   throw new Rollback();
  },{timeout:90000});}catch(error){if(!(error instanceof Rollback))throw error;}
 },95000);
});
