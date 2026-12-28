import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { NextResponse } from 'next/server';
export const GET = withWorkspace(async (request: Request, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  const accounts = await prisma.financialAccount.findMany({ where: { isActive: true, product: { type: { in: ['SAVINGS','CURRENT','DEBIT_CARD'] } } }, include: { product: true }, orderBy: { id:'asc' } });
  return NextResponse.json(accounts.map(a => a.nickname || a.product.name), { headers: { 'Cache-Control': 'no-store' } });
});
