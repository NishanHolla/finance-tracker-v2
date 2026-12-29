import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {previewRule} from '@/lib/tags/service';
export const POST=withWorkspace(async(request,_context,{prisma})=>NextResponse.json(await previewRule(prisma,await request.json()),{headers:{'Cache-Control':'no-store'}}));
