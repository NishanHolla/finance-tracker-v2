import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {previewChannelRule} from '@/lib/channels/service';
export const POST=withWorkspace(async(request,_context,{prisma})=>NextResponse.json(await previewChannelRule(prisma,await request.json()),{headers:{'Cache-Control':'no-store'}}));
