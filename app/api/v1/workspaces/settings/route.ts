import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {exportSettings,importSettings} from '@/lib/workspaces/settings';
import {rememberActivity} from '@/lib/services/activity-memory';
export const GET=withWorkspace(async(_request,_context,{id,prisma})=>{
 await prisma.$transaction((tx:any)=>rememberActivity(tx,id),{timeout:120000});
 return NextResponse.json(await exportSettings(prisma),{headers:{'Cache-Control':'no-store','Content-Disposition':'attachment; filename="finance-tracker-settings.json"'}});
});
export const POST=withWorkspace(async(request,_context,{id,prisma})=>NextResponse.json(await importSettings(prisma,id,await request.json())));
