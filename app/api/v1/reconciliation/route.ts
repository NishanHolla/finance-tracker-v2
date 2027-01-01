import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {reconciliationReview,changeReconciliation,afterImportReconciliation} from '@/lib/services/reconciliation';
export const GET=withWorkspace(async(request,_context,{id,prisma})=>NextResponse.json(await reconciliationReview(prisma,id,new URL(request.url).searchParams.get('deferred')==='1'),{headers:{'Cache-Control':'no-store'}}));
export const POST=withWorkspace(async(request,_context,{id,prisma})=>{
 const body=await request.json();
 return NextResponse.json(body.action==='run'?await afterImportReconciliation(prisma,id):await changeReconciliation(prisma,id,body),{headers:{'Cache-Control':'no-store'}});
});
