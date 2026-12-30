import {NextResponse} from 'next/server';
import {promises as fs} from 'node:fs';
import {prisma as database} from '@/lib/prisma';
import {withWorkspace} from '@/lib/workspaces/server';
import {resetWorkspace} from '@/lib/workspaces/reset';
import {statementStorage} from '@/lib/storage/supabase';
import {auditFilePath} from '@/lib/services/audit-files';
import {InputError} from '@/lib/services/ledger-movements';
export const runtime='nodejs';
export const POST=withWorkspace(async(request,_context,{id})=>{
 const origin=request.headers.get('origin');
 if(origin&&origin!==new URL(request.url).origin)throw new InputError('Reset must be requested from this site.',403);
 const body=await request.json();
 if(body.workspaceId!==id)throw new InputError('The selected workspace changed. Reopen the reset dialog.',409);
 const result=await resetWorkspace(database,id,body.confirmation,async({statements,documents})=>{
  const storage=statements.length?statementStorage():null;
  // Validate every path before removing any file; never delete by a broad bucket prefix.
  if(storage&&statements.some(row=>row.storageOrigin!==storage.origin||row.objectKey!==`${id}/${row.id}.pdf`))throw new InputError('Restore the original Storage configuration before resetting this workspace.',409);
  const paths=documents.map(row=>auditFilePath(row.storedName));
  try{
   if(storage)for(const row of statements){
    const {error}=await storage.client.storage.from(row.bucket).remove([row.objectKey]);
    if(error)throw error;
   }
   for(const path of paths)await fs.rm(path,{force:true});
  }catch{throw new InputError('File cleanup could not finish. Some files may already be removed; database records were kept. Fix Storage access and retry the reset.',502);}
 });
 return NextResponse.json(result,{headers:{'Cache-Control':'no-store'}});
});
