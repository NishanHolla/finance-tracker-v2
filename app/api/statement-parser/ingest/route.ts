import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { NextResponse } from 'next/server';
import { stageStatement } from '@/lib/services/statement-staging';
import { InputError } from '@/lib/services/ledger-movements';
export const POST = withWorkspace(async (request: Request, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try { return NextResponse.json(await stageStatement(prisma, await request.json())); }
  catch (error) {
    if (error instanceof InputError) return NextResponse.json({ error:error.message }, { status:error.status });
    if (error instanceof SyntaxError) return NextResponse.json({ error:'Invalid JSON' }, { status:400 });
    return NextResponse.json({ error:'Could not stage statement rows. No partial batch was saved.' }, { status:500 });
  }
});
