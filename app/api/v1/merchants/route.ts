import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { NextRequest, NextResponse } from "next/server";

export const GET = withWorkspace(async (request: Request, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  const merchants = await prisma.merchant.findMany({ orderBy: { id: "asc" } });
  return NextResponse.json({ merchants });
});

export const POST = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    const body = await request.json();
    const { name, categoryId } = body;
    if (!name) return NextResponse.json({ error: "name required" }, { status: 400 });

    const merchant = await prisma.merchant.create({ data: { userId: workspaceId, name, categoryId: categoryId || null } });
    return NextResponse.json({ merchant }, { status: 201 });
  } catch (err: any) {
    if (err?.code === 'P2025' || err?.status) return workspaceFailure(err);
    if (err.code === "P2002") return NextResponse.json({ error: "merchant exists" }, { status: 409 });
    console.error(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
});
