import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {changeTags,tagsOverview,tagsCatalog} from '@/lib/tags/service';
export const GET=withWorkspace(async(request,_context,{id,prisma})=>NextResponse.json(await (new URL(request.url).searchParams.get('overview')==='1'?tagsOverview(prisma,id):tagsCatalog(prisma,id)),{headers:{'Cache-Control':'no-store'}}));
export const POST=withWorkspace(async(request,_context,{id,prisma})=>NextResponse.json(await changeTags(prisma,id,await request.json())));
