import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {narrationReview,changeNarrationReview} from '@/lib/services/narration-review';
export const GET=withWorkspace(async(request,_context,{id,prisma})=>{
 const params=new URL(request.url).searchParams;
 const result=await narrationReview(prisma,id,{source:params.get('source')||'ALL',accountId:params.get('accountId')});
 return NextResponse.json(params.get('summary')==='1'?{totalEntries:result.totalEntries,totalGroups:result.totalGroups,accounts:result.accounts}:result,{headers:{'Cache-Control':'no-store'}});
});
export const POST=withWorkspace(async(request,_context,{id,prisma})=>{
 const body=await request.json();
 return NextResponse.json(await (!body.action||body.action==='list'?narrationReview(prisma,id,body):changeNarrationReview(prisma,id,body)),{headers:{'Cache-Control':'no-store'}});
});
