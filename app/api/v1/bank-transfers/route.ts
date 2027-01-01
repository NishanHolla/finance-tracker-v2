import {applyResolvedTags} from '@/lib/tags/resolve';
import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { NextResponse } from 'next/server';
import { accountId, InputError } from '@/lib/services/ledger-movements';
import { linkBankTransfer, transferCandidates } from '@/lib/services/bank-transfers';
export const GET = withWorkspace(async (request: Request, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  const raw = await prisma.transaction.findMany({ where: { source: 'BANK_STATEMENT', status: 'POSTED' }, include: { tagSelection:{include:{tag:true}},auditLabel:true,account: { include: { product: true } } }, orderBy: { timestamp: 'desc' } });
  const rules=await prisma.narrationTagRule.findMany({where:{enabled:true},include:{tag:true}});
  const rows=applyResolvedTags(raw,rules);
  const entry = (r: any) => ({ id: r.id, account: r.account.nickname || r.account.product.name, date: r.timestamp.toISOString().slice(0,10), amount: String(r.amount), description: r.notes, currency: r.currency });
  return NextResponse.json({ candidates: transferCandidates(rows).filter(p=>[p.debitId,p.creditId].some(id=>rows.find(r=>r.id===id)?.effectiveTag.category==='UNCLASSIFIED')).map(p => ({ ...p, debit: entry(rows.find(r => r.id === p.debitId)), credit: entry(rows.find(r => r.id === p.creditId)) })), linked: rows.filter(r => r.direction === 'DEBIT' && r.transferGroup).map(r => ({ group: r.transferGroup, debit: entry(r), credit: entry(rows.find(c => c.direction === 'CREDIT' && c.transferGroup === r.transferGroup)) })) }, { headers: { 'Cache-Control':'no-store' } });
});
export const POST = withWorkspace(async (request: Request, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    const body = await request.json();
    await prisma.$transaction(async tx => {
      // The account lock also serializes link/unlink operations with imports.
      await tx.$queryRaw`SELECT id FROM public.financial_accounts WHERE "userId" = ${workspaceId} ORDER BY id FOR UPDATE`;
      if (body.action === 'unlink') {
        if (typeof body.group !== 'string') throw new InputError('A transfer group is required.');
        await tx.transaction.updateMany({ where: { transferGroup: body.group }, data: { transferGroup: null } });
      } else await linkBankTransfer(tx, accountId(body.debitId), accountId(body.creditId));
    }, { timeout: 30000 });
    return NextResponse.json({ success: true });
  } catch (e) { return NextResponse.json({ error: e instanceof InputError ? e.message : 'Could not update transfer match.' }, { status: e instanceof InputError ? e.status : 500 }); }
});
