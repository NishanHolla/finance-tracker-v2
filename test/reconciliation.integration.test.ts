import {describe,it,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {prisma} from '../lib/prisma';
import {workspaceDatabase} from '../lib/workspaces/server';
import {stageStatement} from '../lib/services/statement-staging';
import {importCardStatement} from '../lib/services/card-statements';
import {runReconciliation,reconciliationReview,changeReconciliation} from '../lib/services/reconciliation';
import {clearImportedActivity,clearImportsConfirmation} from '../lib/workspaces/clear-imports';
import {exportSettings,importSettings} from '../lib/workspaces/settings';
import {applyResolvedTags} from '../lib/tags/resolve';
class Rollback extends Error{}
describe('persistent reconciliation and reset-safe reimport',()=>{
 it('matches across imports, remembers rejected/deferred pairs, supports undo and restores corrections without losing setup',async()=>{
  try{await prisma.$transaction(async(tx:any)=>{
   const user=await tx.user.create({data:{name:'Reconciliation fixture'}}),other=await tx.user.create({data:{name:'Other fixture'}});
   const provider=await tx.bank.create({data:{name:'Reconciliation '+randomUUID()}}),product=await tx.accountProduct.create({data:{bankId:provider.id,name:'Bank',type:'SAVINGS'}}),cardProduct=await tx.accountProduct.create({data:{bankId:provider.id,name:'Card',type:'CREDIT_CARD'}});
   const left=await tx.financialAccount.create({data:{userId:user.id,productId:product.id,nickname:'Left',ownerName:'Test Holder'}}),right=await tx.financialAccount.create({data:{userId:user.id,productId:product.id,nickname:'Right',ownerName:'Test Holder'}}),card=await tx.financialAccount.create({data:{userId:user.id,productId:cardProduct.id,nickname:'Card'}});
   const untouched=await tx.financialAccount.create({data:{userId:other.id,productId:product.id,nickname:'Untouched'}});
   const wrap=(id:number)=>workspaceDatabase(id,new Proxy(tx,{get(target,key){if(key==='$transaction')return (callback:any)=>callback(target);const value=target[key];return typeof value==='function'?value.bind(target):value;}}));
   const db=wrap(user.id),root={$transaction:(callback:any)=>callback(tx)};
   const tag=await db.tag.create({data:{userId:user.id,name:'Dining',kind:'SPENDING'}});
   await db.narrationTagRule.create({data:{userId:user.id,phrase:'Custom cafe',normalizedPhrase:'custom cafe',direction:'DEBIT',tagId:tag.id}});
   await db.narrationChannelRule.create({data:{userId:user.id,phrase:'Custom cafe',normalizedPhrase:'custom cafe',direction:'DEBIT',channel:'UPI'}});
   const bankRows=[{date:'2026-01-15',description:'UPIAR/123456789012/DR/HOLDER/holder@bank',debit:'500',credit:''},{date:'2026-01-16',description:'Unknown outbound',debit:'700',credit:''},{date:'2026-02-15',description:'IFT-OPT/IFT/987654321012/111',debit:'900',credit:''},{date:'2026-01-20',description:'An individual correction',debit:'50',credit:''}];
   const rightRows=[{date:'2026-01-15',description:'UPI:REC:123456789012/HOLDER/source@bank',credit:'500',debit:''},{date:'2026-01-16',description:'Unknown inbound',credit:'700',debit:''}];
   const purchase={accountId:card.id,name:'January',periodStart:'2026-01-01',periodEnd:'2026-01-31',deferReconciliation:true,rows:[{date:'2026-01-20',description:'SWIGGY FOOD',debit:'1000',credit:''}]};
   const receipt={accountId:card.id,name:'February',periodStart:'2026-02-01',periodEnd:'2026-02-28',deferReconciliation:true,rows:[{date:'2026-02-15',description:'IFT/987654321012/111',credit:'900',debit:''}]};
   await stageStatement(db,{accountId:left.id,rows:bankRows,importNow:true,deferReconciliation:true});
   await stageStatement(db,{accountId:right.id,rows:rightRows,importNow:true,deferReconciliation:true});
   await importCardStatement(db,user.id,purchase);await importCardStatement(db,user.id,receipt);
   const corrected=await db.transaction.findFirstOrThrow({where:{notes:'An individual correction'}});
   await db.transaction.update({where:{id:corrected.id},data:{userNote:'Preserve this note',paymentChannelOverride:'CASH'}});
   await db.transactionTagSelection.create({data:{transactionId:corrected.id,tagId:tag.id}});
   const before=await db.transaction.findMany({orderBy:{id:'asc'},select:{id:true,amount:true,timestamp:true,direction:true,notes:true}});
   const first=await runReconciliation(db,user.id);expect(first).toMatchObject({selfTransfers:1,cardPayments:1});
   expect(await db.cardReceiptMatch.count()).toBe(1);expect(await db.cardStatementPayment.count()).toBe(1);
   expect(await db.transaction.findMany({orderBy:{id:'asc'},select:{id:true,amount:true,timestamp:true,direction:true,notes:true}})).toEqual(before);
   expect(await runReconciliation(db,user.id)).toMatchObject({selfTransfers:0,cardPayments:0});
   const strongHistory=(await reconciliationReview(db,user.id)).history.find((h:any)=>h.type==='SELF_TRANSFER')!;
   await changeReconciliation(db,user.id,{action:'undo',key:strongHistory.key});await runReconciliation(db,user.id);
   const undone=await db.transaction.findFirstOrThrow({where:{notes:bankRows[0].description},include:{tagSelection:{include:{tag:true}}}});
   expect(undone.transferGroup).toBeNull();expect(applyResolvedTags([undone],[])[0].effectiveTag.category).toBe('UNCLASSIFIED');
   let review=await reconciliationReview(db,user.id);expect(review.pending).toBe(1);
   const key=review.candidates[0].key;
   await changeReconciliation(db,user.id,{action:'later',key});expect((await reconciliationReview(db,user.id)).pending).toBe(0);expect((await reconciliationReview(db,user.id,true)).pending).toBe(1);
   await changeReconciliation(db,user.id,{action:'confirm',key});expect((await reconciliationReview(db,user.id)).pending).toBe(0);
   await changeReconciliation(db,user.id,{action:'undo',key});expect((await reconciliationReview(db,user.id)).pending).toBe(0);
   await changeReconciliation(db,user.id,{action:'reject',key});
   await clearImportedActivity(root,user.id,clearImportsConfirmation(user.name,user.id));
   expect(await db.financialAccount.count()).toBe(3);expect(await db.narrationTagRule.count()).toBe(1);expect(await db.narrationChannelRule.count()).toBe(1);expect(await db.activityMemory.count()).toBeGreaterThan(0);expect(await db.transaction.count()).toBe(0);
   expect(await tx.financialAccount.findUnique({where:{id:untouched.id}})).not.toBeNull();
   const settings=await exportSettings(db);expect(settings.format).toBe('finance-tracker-settings');
   const restored=await importSettings(wrap(other.id),other.id,settings);expect(restored.accounts).toBe(3);expect(await tx.financialAccount.count({where:{userId:other.id}})).toBe(4);
   // Reverse the import order after clearing, preserving rejection and personal corrections.
   await importCardStatement(db,user.id,receipt);await importCardStatement(db,user.id,purchase);
   await stageStatement(db,{accountId:right.id,rows:rightRows,importNow:true,deferReconciliation:true});await stageStatement(db,{accountId:left.id,rows:bankRows,importNow:true,deferReconciliation:true});
   await runReconciliation(db,user.id);review=await reconciliationReview(db,user.id);expect(review.pending).toBe(0);expect(await db.cardReceiptMatch.count()).toBe(1);
   const saved=await db.transaction.findFirstOrThrow({where:{notes:'An individual correction'},include:{tagSelection:{include:{tag:true}}}});
   expect(saved).toMatchObject({userNote:'Preserve this note',paymentChannelOverride:'CASH',tagSelection:{tagId:tag.id}});
   expect(applyResolvedTags([saved],[])[0].effectiveTag.tagName).toBe('Dining');
   await db.transaction.update({where:{id:saved.id},data:{userNote:'A newer note'}});
   await stageStatement(db,{accountId:left.id,rows:bankRows,importNow:true,deferReconciliation:true});
   expect((await db.transaction.findUnique({where:{id:saved.id}}))?.userNote).toBe('A newer note');
   expect(await tx.transaction.count({where:{account:{userId:other.id}}})).toBe(0);
   throw new Rollback();
  },{timeout:180000,maxWait:15000});}catch(error){if(!(error instanceof Rollback))throw error;}
 },190000);
});
