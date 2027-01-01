import {NextResponse} from 'next/server';
import {prisma as database} from '@/lib/prisma';
import {withWorkspace} from '@/lib/workspaces/server';
import {clearImportedActivity} from '@/lib/workspaces/clear-imports';
import {InputError} from '@/lib/services/input-error';
export const POST=withWorkspace(async(request,_context,{id})=>{
 const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)throw new InputError('Clear imports must be requested from this site.',403);
 const body=await request.json();if(body.workspaceId!==id)throw new InputError('The selected workspace changed.',409);
 return NextResponse.json(await clearImportedActivity(database,id,body.confirmation));
});
