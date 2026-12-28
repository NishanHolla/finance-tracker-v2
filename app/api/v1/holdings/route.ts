import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { importHoldings } from '@/lib/services/holdings-import';
import { InputError } from '@/lib/services/ledger-movements';
import { NextRequest, NextResponse } from "next/server";

const mapHolding = (h: any) => ({
  id: h.id,
  accountId: h.accountId,
  isin: h.isin,
  scripName: h.scripName,
  quantity: Number(h.quantity),
  freeQty: h.freeQty != null ? Number(h.freeQty) : null,
  rate: h.rate != null ? Number(h.rate) : null,
  valuation: h.valuation != null ? Number(h.valuation) : null,
  asOfDate: h.asOfDate?.toISOString() ?? null,
  createdAt: h.createdAt.toISOString(),
  updatedAt: h.updatedAt.toISOString(),
  account: h.account
    ? {
        account_id: h.account.id,
        nickname: h.account.nickname,
        bank: h.account.product?.bank?.name ?? "",
        product_name: h.account.product?.name ?? "",
      }
    : undefined,
});

export const GET = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  const { searchParams } = new URL(request.url);
  const accountId = searchParams.get("accountId") ?? searchParams.get("account_id");

  const where: any = {};
  if (accountId) where.accountId = parseInt(accountId, 10);

  const holdings = await prisma.holding.findMany({
    where,
    include: { account: { include: { product: { include: { bank: true } } } } },
    orderBy: { scripName: "asc" },
  });

  return NextResponse.json({ holdings: holdings.map(mapHolding) });
});

export const POST = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    return NextResponse.json(await importHoldings(prisma, await request.json()));
  } catch (error) {
    if (error instanceof InputError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof SyntaxError) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    console.error('Holdings import failed', error);
    return NextResponse.json({ error: 'Import failed. Existing holdings have been preserved.' }, { status: 500 });
  }
});

export const DELETE = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const accountId = searchParams.get("accountId");

    if (id) {
      const holding = await prisma.holding.delete({ where: { id: Number(id) } });
      const all = await prisma.holding.findMany({ where: { accountId: holding.accountId } });
      const sum = all.reduce((s, h) => s + (h.valuation != null ? Number(h.valuation) : 0), 0);
      await prisma.financialAccount.update({
        where: { id: holding.accountId },
        data: { currentBalance: sum.toString() },
      });
      return NextResponse.json({ success: true, id: Number(id) });
    }

    if (accountId) {
      await prisma.holding.deleteMany({ where: { accountId: Number(accountId) } });
      await prisma.financialAccount.update({
        where: { id: Number(accountId) },
        data: { currentBalance: "0" },
      });
      return NextResponse.json({ success: true, accountId: Number(accountId) });
    }

    return NextResponse.json({ error: "id or accountId required" }, { status: 400 });
  } catch (err: any) {
    if (err?.code === 'P2025' || err?.status) return workspaceFailure(err);
    console.error(err);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
});
