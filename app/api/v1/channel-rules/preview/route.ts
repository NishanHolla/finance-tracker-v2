import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {previewChannelRule} from '@/lib/channels/service';
export const POST=withWorkspace(async(request,_context,{prisma,id})=>NextResponse.json(await previewChannelRule(prisma,await request.json(),id),{headers:{'Cache-Control':'no-store'}}));
