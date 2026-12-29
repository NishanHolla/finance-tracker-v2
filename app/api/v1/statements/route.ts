import {DOCUMENT_TYPES} from '@/lib/storage/document-types';
import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {archiveStatement,publicStatement} from '@/lib/services/statement-library';
import {statementStorageStatus} from '@/lib/storage/supabase';
import {InputError} from '@/lib/services/ledger-movements';
export const runtime='nodejs';
export const GET=withWorkspace(async(request,_context,{prisma})=>{
 const p=new URL(request.url).searchParams;
 if(p.get('configuration')==='1')return NextResponse.json({storage:statementStorageStatus()},{headers:{'Cache-Control':'no-store'}});
const kind=p.get('kind'),accountId=p.get('accountId'),query=p.get('q')?.trim().slice(0,150);
 const rows=await prisma.uploadedStatement.findMany({where:{...(kind&&Object.hasOwn(DOCUMENT_TYPES,kind)?{kind}:{}),...(accountId?{accountId:Number(accountId)}:{}),...(query?{OR:[{name:{contains:query,mode:'insensitive'}},{originalFilename:{contains:query,mode:'insensitive'}}]}:{})},include:{account:{include:{product:true}},_count:{select:{statementRows:true,transactions:true}}},orderBy:{createdAt:'desc'}});
 return NextResponse.json({statements:rows.map(publicStatement),storage:statementStorageStatus()},{headers:{'Cache-Control':'no-store'}});
});
export const POST=withWorkspace(async(request,_context,{id,prisma})=>{
 if(Number(request.headers.get('content-length')||0)>11*1024*1024)throw new InputError('Choose a PDF up to 10 MB.');
 const form=await request.formData();const result=await archiveStatement(prisma,id,{file:form.get('file') as File,kind:String(form.get('kind')||'BANK'),accountId:form.get('accountId'),name:form.get('name'),periodStart:form.get('periodStart'),periodEnd:form.get('periodEnd')});
 return NextResponse.json(result,{status:result.reused?200:201,headers:{'Cache-Control':'no-store'}});
});
