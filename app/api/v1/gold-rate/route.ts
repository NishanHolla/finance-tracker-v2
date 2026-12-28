import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { NextRequest, NextResponse } from "next/server";
import { validGoldRate } from "@/lib/utils/gold-valuation";

export const GET = withWorkspace(async (request: Request, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  const rate = await prisma.goldRate.findUnique({ where: { id: 1 } });
  return NextResponse.json({ rate: rate ? { perGram: rate.perGram.toString(), updatedAt: rate.updatedAt.toISOString() } : null });
});

export const PUT = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  let body;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!validGoldRate(body?.perGram)) {
    return NextResponse.json({ error: "Enter a positive INR rate per gram, up to 99,999,999.99, with at most two decimal places." }, { status: 400 });
  }
  const rate = await prisma.goldRate.upsert({
    where: { id: 1 },
    create: { id: 1, perGram: body.perGram },
    update: { perGram: body.perGram },
  });
  return NextResponse.json({ rate: { perGram: rate.perGram.toString(), updatedAt: rate.updatedAt.toISOString() } });
});
