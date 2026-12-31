import {describe,it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {prisma} from '../lib/prisma';
import {workspaceDatabase} from '../lib/workspaces/server';
import {archiveStatement} from '../lib/services/statement-library';
import {DOCUMENT_TYPES} from '../lib/storage/document-types';
import {textPdf} from './fixtures/pdf';
const storage=vi.hoisted(()=>({upload:vi.fn(async()=>({error:null})),getBucket:vi.fn(async()=>({data:{public:false},error:null}))}));
vi.mock('../lib/storage/supabase',async original=>({
 ...await original<typeof import('../lib/storage/supabase')>(),
 statementStorage:()=>({origin:'https://storage.example.invalid',bucket:'synthetic-private',client:{storage:{getBucket:storage.getBucket,from:()=>({upload:storage.upload})}}}),
}));
class Rollback extends Error{}
describe('saved statement document types',()=>{
 it('archives credit-card originals, reuses retries and accepts every supported document kind',async()=>{
  try{await prisma.$transaction(async tx=>{
   const user=await tx.user.create({data:{name:'Archive fixture'}});
   const bank=await tx.bank.create({data:{name:'Archive fixture '+randomUUID()}});
   const product=await tx.accountProduct.create({data:{bankId:bank.id,name:'Synthetic card',type:'CREDIT_CARD'}});
   const account=await tx.financialAccount.create({data:{userId:user.id,productId:product.id}});
   const db=workspaceDatabase(user.id,new Proxy(tx,{get(target,key){if(key==='$transaction')return (run:(client:typeof tx)=>Promise<unknown>)=>run(target);const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}}));
   const file=new File([Buffer.from(textPdf([[{text:'Synthetic statement',x:40,y:700}]]))],'synthetic-card.pdf',{type:'application/pdf'});
   const input={file,kind:'CREDIT_CARD',accountId:account.id,name:'Synthetic card original',periodStart:'2026-01-01',periodEnd:'2026-01-31'};
   const result=await archiveStatement(db,user.id,input);
   expect(result.statement).toMatchObject({kind:'CREDIT_CARD',status:'READY',accountId:account.id,name:input.name});
   expect(storage.upload).toHaveBeenCalledTimes(1);expect(storage.getBucket).toHaveBeenCalled();
   expect((await archiveStatement(db,user.id,input)).reused).toBe(true);expect(storage.upload).toHaveBeenCalledTimes(1);
   expect(await db.transaction.count()).toBe(0);expect(await db.cardStatement.count()).toBe(0);
   await tx.uploadedStatement.createMany({data:Object.keys(DOCUMENT_TYPES).map(kind=>({id:randomUUID(),userId:user.id,kind,name:'Synthetic '+kind,originalFilename:'fixture.pdf',bucket:'synthetic-private',objectKey:randomUUID()+'.pdf',storageOrigin:'https://storage.example.invalid',size:100,sha256:randomUUID(),dedupeKey:randomUUID(),status:'READY'}))});
   expect(await db.uploadedStatement.count()).toBe(Object.keys(DOCUMENT_TYPES).length+1);
   throw new Rollback();
  },{timeout:45000});}catch(error){if(!(error instanceof Rollback))throw error;}
 },50000);
});
