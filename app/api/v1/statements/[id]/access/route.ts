import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {statementAccess} from '@/lib/services/statement-library';
export const runtime='nodejs';
export const GET=withWorkspace(async(request,{params},{id:workspaceId,prisma})=>{
 const {id}=await params;return NextResponse.json(await statementAccess(prisma,workspaceId,id,new URL(request.url).searchParams.get('download')==='1'),{headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
});
