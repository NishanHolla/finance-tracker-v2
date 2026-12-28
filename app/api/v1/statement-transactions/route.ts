import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { importStatement } from '@/lib/services/statement-import';
import { InputError } from '@/lib/services/ledger-movements';
import { NextRequest, NextResponse } from 'next/server';
import { calculateTxnId } from '@/lib/utils/transaction-id';

export const runtime = 'nodejs';

export const GET = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    const { searchParams } = new URL(request.url);
    const accountNameFilter = searchParams.get('account_name');
    const targetAccountId = searchParams.get('target_account_id');
    const excludeExisting = searchParams.get('exclude_existing') !== 'false'; // default true

    if (!targetAccountId) return NextResponse.json({ transactions: [], accounts: [], total_count: 0, duplicate_count: 0 });
    // Only rows explicitly staged for this bank account can enter its ledger.
    const staged = await prisma.statementTransaction.findMany({ where: { accountId: Number(targetAccountId) }, orderBy: { id: 'desc' } });
    const statementRows = staged.map(r => ({ id:r.id, txn_date:r.txnDate, description:r.description, debit:r.debit, credit:r.credit, balance:r.balance, account_name:r.accountName, account_id:r.accountId }));

    const statementAccounts = Array.from(
      new Set(statementRows.map((r) => r.account_name).filter(Boolean))
    ) as string[];

    // Fetch all existing tracker transactions to compare calculated IDs
    const existingTxns = await prisma.transaction.findMany({
      where: targetAccountId ? { accountId: Number(targetAccountId), source: 'BANK_STATEMENT' } : { id: -1 },
      include: { merchant: true },
    });

    const existingIdsSet = new Set<string>();
    for (const tx of existingTxns) {
      if (tx.referenceId) {
        existingIdsSet.add(tx.referenceId);
      }
      const calcId = calculateTxnId({
        date: tx.timestamp,
        direction: tx.direction,
        amount: Number(tx.amount),
        description: tx.merchant?.name || tx.notes || '',
      });
      existingIdsSet.add(calcId);
    }

    const processedStatementTxns = statementRows.map((r) => {
      const isDebit = r.debit != null && Number(r.debit) > 0;
      const direction = isDebit ? 'DEBIT' : 'CREDIT';
      const amount = isDebit ? Number(r.debit) : Number(r.credit || 0);

      const calculated_id = calculateTxnId({
        date: r.txn_date ?? '',
        direction,
        amount,
        description: r.description || '',
      });

      return {
        id: r.id,
        account_id: r.account_id,
        date: r.txn_date ?? '',
        description: r.description || '',
        debit: r.debit != null ? Number(r.debit) : null,
        credit: r.credit != null ? Number(r.credit) : null,
        balance: r.balance != null ? Number(r.balance) : null,
        amount,
        direction,
        account_name: r.account_name || 'Unassigned',
        calculated_id,
        is_duplicate: existingIdsSet.has(calculated_id),
      };
    });

    let filtered = processedStatementTxns;
    if (accountNameFilter && accountNameFilter !== 'ALL') {
      filtered = filtered.filter((t) => t.account_name === accountNameFilter);
    }

    const totalCount = filtered.length;
    const duplicateCount = filtered.filter((t) => t.is_duplicate).length;
    const availableTxns = excludeExisting ? filtered.filter((t) => !t.is_duplicate) : filtered;

    return NextResponse.json({
      transactions: availableTxns,
      accounts: statementAccounts,
      total_count: totalCount,
      duplicate_count: duplicateCount,
    });
  } catch (error: any) {
    if (error?.code === 'P2025' || error?.status) return workspaceFailure(error);
    console.error('Error fetching statement transactions:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to fetch statement transactions' },
      { status: 500 }
    );
  }
});

export const POST = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    return NextResponse.json(await importStatement(prisma, await request.json()), { status: 201 });
  } catch (error) {
    if (error instanceof InputError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof SyntaxError) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    console.error('Statement import failed', error);
    return NextResponse.json({ error: 'Import failed. No partial batch was saved.' }, { status: 500 });
  }
});
