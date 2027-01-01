import {exportSettings} from '../lib/workspaces/settings';
import {describe,it,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {prisma} from '../lib/prisma';
import {workspaceDatabase} from '../lib/workspaces/server';
import {importCardStatement} from '../lib/services/card-statements';
import {clearImportedActivity,clearImportsConfirmation} from '../lib/workspaces/clear-imports';
class Rollback extends Error{}
describe('card annotation memory',()=>{
 it('restores notes and individual card tags, preserves newer edits on duplicate imports and forgets explicitly cleared annotations',async()=>{
  try{await prisma.$transaction(async(tx:any)=>{
   const user=await tx.user.create({data:{name:'Card annotation fixture'}}),other=await tx.user.create({data:{name:'Other owner'}}),bank=await tx.bank.create({data:{name:'Annotation '+randomUUID()}}),product=await tx.accountProduct.create({data:{bankId:bank.id,name:'Card',type:'CREDIT_CARD'}}),account=await tx.financialAccount.create({data:{userId:user.id,productId:product.id}}),otherAccount=await tx.financialAccount.create({data:{userId:other.id,productId:product.id}});
   const root=new Proxy(tx,{get(target,key){if(key==='$transaction')return (run:any)=>run(target);const value=target[key];return typeof value==='function'?value.bind(target):value;}}),db=workspaceDatabase(user.id,root);
   const tag=await db.tag.create({data:{userId:user.id,name:'Dining',kind:'SPENDING'}});
   const body={accountId:account.id,deferReconciliation:true,rows:[{date:'2026-01-01',description:'SWIGGY FOOD',debit:'100',credit:''}]};
   await expect(importCardStatement(root,user.id,{...body,accountId:otherAccount.id})).rejects.toThrow('credit-card account');
   await importCardStatement(db,user.id,body);
   let line=await db.cardStatementLine.findFirstOrThrow();
   await db.cardStatementLine.update({where:{id:line.id},data:{userNote:'Original note',hasTagOverride:true,tagId:tag.id}});
   expect((await exportSettings(db)).memories).toMatchObject([{data:{userNote:'Original note',hasTagOverride:true,tagId:tag.id}}]);
   expect(await db.activityMemory.count()).toBe(0);
   await clearImportedActivity(root,user.id,clearImportsConfirmation(user.name,user.id));
   await importCardStatement(db,user.id,body);line=await db.cardStatementLine.findFirstOrThrow();
   expect(line).toMatchObject({userNote:'Original note',hasTagOverride:true,tagId:tag.id});
   await db.cardStatementLine.update({where:{id:line.id},data:{userNote:'Newer note'}});
   expect((await importCardStatement(db,user.id,body)).count).toBe(0);
   expect((await db.cardStatementLine.findFirstOrThrow()).userNote).toBe('Newer note');
   await db.cardStatementLine.update({where:{id:line.id},data:{userNote:null,hasTagOverride:false,tagId:null}});
   await clearImportedActivity(root,user.id,clearImportsConfirmation(user.name,user.id));
   expect(await db.activityMemory.count()).toBe(0);
   expect((await exportSettings(db)).memories).toEqual([]);
   await importCardStatement(db,user.id,body);expect(await db.cardStatementLine.findFirstOrThrow()).toMatchObject({userNote:null,hasTagOverride:false,tagId:null});
   throw new Rollback();
  },{timeout:90000});}catch(error){if(!(error instanceof Rollback))throw error;}
 },95000);
});
