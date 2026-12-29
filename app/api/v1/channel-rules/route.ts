import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {changeChannelRules} from '@/lib/channels/service';
export const GET=withWorkspace(async(_request,_context,{prisma})=>NextResponse.json({rules:await prisma.narrationChannelRule.findMany({orderBy:{updatedAt:'desc'}})},{headers:{'Cache-Control':'no-store'}}));
export const POST=withWorkspace(async(request,_context,{prisma,id})=>NextResponse.json(await changeChannelRules(prisma,id,await request.json())));
