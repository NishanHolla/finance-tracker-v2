import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { stageStatement } from '@/lib/services/statement-staging';
import { InputError } from '@/lib/services/ledger-movements';
export async function POST(request: Request) {
  try { return NextResponse.json(await stageStatement(prisma, await request.json())); }
  catch (error) {
    if (error instanceof InputError) return NextResponse.json({ error:error.message }, { status:error.status });
    if (error instanceof SyntaxError) return NextResponse.json({ error:'Invalid JSON' }, { status:400 });
    return NextResponse.json({ error:'Could not stage statement rows. No partial batch was saved.' }, { status:500 });
  }
}
