import {DOCUMENT_TYPES} from '../storage/document-types';
import {createHash,randomUUID} from 'node:crypto';
import {InputError,accountId} from './ledger-movements';
import {MAX_STATEMENT_BYTES,privateBucket,statementStorage} from '../storage/supabase';
export function displayStatementName(value:unknown,fallback='Statement'){
 const name=(typeof value==='string'?value:'').replace(/[\u0000-\u001f\u007f]/g,' ').trim()||fallback;
 if(name.length>150)throw new InputError('Use a file name up to 150 characters.');return name;
}
export function statementPeriod(from:unknown,to:unknown){
 function date(value:unknown){if(value==null||value==='')return null;if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw new InputError('Choose valid statement-period dates.');return new Date(value+'T00:00:00Z');}
 const periodStart=date(from),periodEnd=date(to);if(periodStart&&periodEnd&&periodStart>periodEnd)throw new InputError('The statement end date must follow its start date.');return {periodStart,periodEnd};
}
export async function validateStatementAccount(db:any,id:unknown,kind:string){
 if(!Object.hasOwn(DOCUMENT_TYPES,kind))throw new InputError('Choose a bank statement or holdings report.');
 if(!['BANK','CREDIT_CARD','HOLDINGS'].includes(kind)){if(id!=null&&id!=='')throw new InputError('Supporting documents belong to the workspace, not a bank or demat account.');return null;}
 if(id==null||id==='')return null;
 const account=await db.financialAccount.findUnique({where:{id:accountId(id)},include:{product:true}});
 if(!account)throw new InputError('Account not found in this workspace.',404);
 if(!(kind==='BANK'?['SAVINGS','CURRENT','DEBIT_CARD']:kind==='CREDIT_CARD'?['CREDIT_CARD']:['DEMAT']).includes(account.product.type))throw new InputError(kind==='BANK'?'Choose a bank account; use the credit-card statement type for card accounts.':kind==='CREDIT_CARD'?'Choose a credit-card account.':'Choose a demat account for a holdings report.');
 return account;
}
export function publicStatement(row:any){
 return {id:row.id,name:row.name,originalFilename:row.originalFilename,kind:row.kind,status:row.status,size:row.size,mimeType:row.mimeType,accountId:row.accountId,account:row.account?{id:row.account.id,name:row.account.nickname||row.account.product?.name}:null,periodStart:row.periodStart,periodEnd:row.periodEnd,createdAt:row.createdAt,updatedAt:row.updatedAt,lastError:row.lastError,counts:row._count};
}
export async function archiveStatement(db:any,userId:number,body:{file:File;kind:string;accountId?:unknown;name?:unknown;periodStart?:unknown;periodEnd?:unknown}){
 const {file,kind}=body;
 if(!(file instanceof File)||!file.size||file.size>MAX_STATEMENT_BYTES)throw new InputError('Choose a PDF up to 10 MB.');
 const account=await validateStatementAccount(db,body.accountId,kind);
 const bytes=Buffer.from(await file.arrayBuffer());
 if(bytes.subarray(0,1024).indexOf('%PDF-')<0)throw new InputError('The original file must be a PDF.');
 const originalFilename=file.name.replace(/[\\/\u0000-\u001f\u007f]/g,'_').slice(0,255)||'statement.pdf';
 const name=displayStatementName(body.name,originalFilename.replace(/\.pdf$/i,'').slice(0,150));
 const period=statementPeriod(body.periodStart,body.periodEnd);
 const sha256=createHash('sha256').update(bytes).digest('hex');
 const dedupeKey=createHash('sha256').update(`${userId}|${kind}|${account?.id||0}|${sha256}`).digest('hex');
 const storage=statementStorage();await privateBucket(storage.client,storage.bucket);
 const reservation=await db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id = ${userId} FOR UPDATE`;
  const old=await tx.uploadedStatement.findUnique({where:{dedupeKey}});
  if(old?.status==='READY')return {record:old,reused:true};
  if(old?.status==='PENDING'&&Date.now()-+old.updatedAt<5*60000)throw new InputError('This PDF is already being saved. Refresh the Statements library shortly.',409);
  if(old&&old.storageOrigin!==storage.origin)throw new InputError('This record belongs to a different Storage project. Restore the original project configuration to retry it.',409);
  if(old)return {record:await tx.uploadedStatement.update({where:{id:old.id},data:{name,...period,status:'PENDING',lastError:null,bucket:storage.bucket}}),reused:false};
  const id=randomUUID();
  const record=await tx.uploadedStatement.create({data:{id,userId,accountId:account?.id||null,name,originalFilename,kind,...period,bucket:storage.bucket,objectKey:`${userId}/${id}.pdf`,storageOrigin:storage.origin,mimeType:'application/pdf',size:bytes.length,sha256,dedupeKey,status:'PENDING'}});
  return {record,reused:false};
 });
 if(reservation.reused)return {statement:publicStatement(reservation.record),reused:true};
 const record=reservation.record;
 try {
  // The retry path is immutable: this key is reserved for exactly this file hash.
  const {error}=await storage.client.storage.from(record.bucket).upload(record.objectKey,bytes,{contentType:'application/pdf',cacheControl:'0',upsert:true});
  if(error)throw new Error('Object upload failed');
  const saved=await db.uploadedStatement.update({where:{id:record.id},data:{status:'READY',lastError:null}});
  return {statement:publicStatement(saved),reused:false};
 }catch{
  await db.uploadedStatement.update({where:{id:record.id},data:{status:'FAILED',lastError:'The original PDF could not be saved. Choose the same PDF again to retry.'}}).catch(()=>{});
  throw new InputError('Could not save the original PDF. Check Supabase Storage and the server credentials; parsing/import has not continued.',502);
 }
}
export async function statementAccess(db:any,userId:number,id:string,download=false){
 const row=await db.uploadedStatement.findUnique({where:{id}});
 if(!row||row.status!=='READY')throw new InputError('Saved statement not found in this workspace.',404);
 const storage=statementStorage();
 if(row.storageOrigin!==storage.origin||row.objectKey!==`${userId}/${row.id}.pdf`)throw new InputError('The original Storage project or file path does not match this record.',409);
 await privateBucket(storage.client,row.bucket);
 const filename=displayStatementName(row.name).replace(/[\\/"\r\n]/g,'_');
 const {data,error}=await storage.client.storage.from(row.bucket).createSignedUrl(row.objectKey,300,download?{download:filename.toLowerCase().endsWith('.pdf')?filename:filename+'.pdf'}:undefined);
 if(error||!data?.signedUrl)throw new InputError('Could not open the saved PDF. The file may be unavailable in Storage.',502);
 return {url:data.signedUrl,expiresAt:new Date(Date.now()+300000).toISOString(),statement:publicStatement(row)};
}
