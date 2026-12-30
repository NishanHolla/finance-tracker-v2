import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {accountId} from '@/lib/services/ledger-movements';
import {classifyCardLine} from '@/lib/services/card-statements';
export const POST=withWorkspace(async(request,{params},{id,prisma})=>{
 const {id:lineId}=await params;
 return NextResponse.json(await classifyCardLine(prisma,id,accountId(lineId),await request.json()));
});
