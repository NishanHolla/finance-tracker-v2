import {describe,it,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {prisma} from '../lib/prisma';
import {workspaceDatabase} from '../lib/workspaces/server';
import {narrationReview,changeNarrationReview} from '../lib/services/narration-review';
import {importCardStatement} from '../lib/services/card-statements';
class Rollback extends Error{}
describe('persistent bank and card narration review',()=>{
 it('resumes earlier imports, scopes assignments and applies saved rules to future card entries without extra cash movements',async()=>{
  try{await prisma.$transaction(async tx=>{
   const user=await tx.user.create({data:{name:'Narration queue fixture'}}),other=await tx.user.create({data:{name:'Other queue fixture'}});
   const bank=await tx.bank.create({data:{name:'Queue fixture '+randomUUID()}});
   const product=await tx.accountProduct.create({data:{bankId:bank.id,name:'Synthetic bank',type:'SAVINGS'}}),cardProduct=await tx.accountProduct.create({data:{bankId:bank.id,name:'Synthetic card',type:'CREDIT_CARD'}});
   const account=await tx.financialAccount.create({data:{userId:user.id,productId:product.id}}),card=await tx.financialAccount.create({data:{userId:user.id,productId:cardProduct.id}}),otherAccount=await tx.financialAccount.create({data:{userId:other.id,productId:product.id}});
   const manualTag=await tx.tag.create({data:{userId:user.id,name:'Dining',kind:'SPENDING'}});
   for(let index=0;index<4;index++){
    const row=await tx.transaction.create({data:{accountId:account.id,timestamp:new Date('2026-01-01'),amount:100,direction:'DEBIT',source:'BANK_STATEMENT',notes:'UPI Synthetic Merchant REF'+(1000+index),transferGroup:index===3?'synthetic-transfer':null}});
    if(index===2)await tx.transactionTagSelection.create({data:{transactionId:row.id,tagId:manualTag.id}});
   }
   await tx.transaction.create({data:{accountId:otherAccount.id,timestamp:new Date(),amount:100,direction:'DEBIT',source:'BANK_STATEMENT',notes:'UPI Synthetic Merchant REF999'}});
   const wrap=(id:number)=>workspaceDatabase(id,new Proxy(tx,{get(target,key){if(key==='$transaction')return (run:any)=>run(target);const value=(target as any)[key];return typeof value==='function'?value.bind(target):value;}}));
   const db=wrap(user.id),otherDb=wrap(other.id);
   await importCardStatement(db,user.id,{accountId:card.id,rows:[{date:'2026-01-01',description:'Synthetic Merchant REF2000',debit:'100',credit:''},{date:'2026-01-02',description:'Synthetic Merchant REF2001',debit:'200',credit:''},{date:'2026-01-03',description:'PAYMENT RECEIVED THANK YOU',debit:'',credit:'300'}]});
   const queue=await narrationReview(db,user.id,{});
   expect(queue.totalEntries).toBe(4);expect(queue.totalGroups).toBe(2);
   expect((await narrationReview(db,user.id,{})).totalEntries).toBe(4);
   expect((await narrationReview(db,user.id,{source:'BANK',accountId:otherAccount.id})).totalEntries).toBe(0);
   const bankGroup=queue.groups.find(group=>group.source==='BANK')!;const cardGroup=queue.groups.find(group=>group.source==='CREDIT_CARD')!;
   expect((await narrationReview(db,user.id,{skipKeys:[bankGroup.key]})).remainingGroups).toBe(1);
   expect((await narrationReview(db,user.id,{})).remainingGroups).toBe(2);
   const groceries=queue.tags.find((tag:any)=>tag.name==='Groceries')!;
   await expect(changeNarrationReview(otherDb,other.id,{action:'assign',source:'BANK',accountId:account.id,groupKey:bankGroup.key,tagId:groceries.id})).rejects.toThrow('changed or was classified');
   const assigned=await changeNarrationReview(db,user.id,{action:'assign',source:'BANK',accountId:account.id,groupKey:bankGroup.key,tagId:groceries.id});expect(assigned.count).toBe(2);
   expect((await narrationReview(db,user.id,{})).totalEntries).toBe(2);
   const rule={action:'preview',source:'CREDIT_CARD',accountId:card.id,groupKey:cardGroup.key,tagId:groceries.id,phrase:'synthetic merchant'};
   const preview=await changeNarrationReview(db,user.id,rule);expect(preview).toMatchObject({matches:6,affected:2,overrides:3,protected:1,sources:{BANK:4,CREDIT_CARD:2}});
   await changeNarrationReview(db,user.id,{...rule,action:'rule'});
   expect((await narrationReview(db,user.id,{})).totalEntries).toBe(0);
   await importCardStatement(db,user.id,{accountId:card.id,rows:[{date:'2026-02-01',description:'Synthetic Merchant REF9999',debit:'150',credit:''}]});
   expect((await narrationReview(db,user.id,{source:'CREDIT_CARD'})).totalEntries).toBe(0);
   expect((await narrationReview(otherDb,other.id,{})).totalEntries).toBe(1);
   expect(await tx.transaction.count({where:{accountId:account.id}})).toBe(4);
   throw new Rollback();
  },{timeout:90000});}catch(error){if(!(error instanceof Rollback))throw error;}
 },95000);
});
