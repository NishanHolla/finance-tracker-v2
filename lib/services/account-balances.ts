import { Prisma } from '@prisma/client';
import { goldValue } from '../utils/gold-valuation';

export type LedgerTotals = { debit: Prisma.Decimal; credit: Prisma.Decimal; lastTransaction: Date | null };
export const emptyTotals = (): LedgerTotals => ({ debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(0), lastTransaction: null });

export function calculateAccountBalance(account: any, totals: LedgerTotals, goldRate: Prisma.Decimal | null) {
  const type = account.product.type;
  const opening = new Prisma.Decimal(account.openingBalance ?? 0);
  let balance: Prisma.Decimal;
  if (type === 'GOLD') balance = new Prisma.Decimal(goldValue(account.grams, goldRate) ?? account.currentBalance ?? 0);
  else if (type === 'DEMAT' || type === 'FD') balance = new Prisma.Decimal(account.currentBalance ?? 0);
  else if (type === 'CREDIT_CARD' || type === 'LOAN') balance = opening.plus(totals.debit).minus(totals.credit);
  else balance = opening.plus(totals.credit).minus(totals.debit);

  const emiBlocked = (account.emis ?? []).filter((e: any) => e.isActive).reduce((sum: Prisma.Decimal, emi: any) => {
    if (emi.totalMonths <= 0) return sum.plus(emi.principal);
    const paid = Math.min(Math.max(emi.paymentsMade, 0), emi.totalMonths);
    return sum.plus(new Prisma.Decimal(emi.principal).times(emi.totalMonths - paid).div(emi.totalMonths));
  }, new Prisma.Decimal(0)).toDecimalPlaces(2);
  const available = type === 'CREDIT_CARD' && account.creditLimit != null
    ? Prisma.Decimal.max(0, new Prisma.Decimal(account.creditLimit).minus(balance).minus(emiBlocked)).toDecimalPlaces(2)
    : null;
  return { balance: Number(balance.toDecimalPlaces(2)), emiBlocked: Number(emiBlocked), available: available == null ? undefined : Number(available), lastTransaction: totals.lastTransaction?.toISOString() ?? null };
}

export async function accountBalanceMap(db: any, accounts: any[], goldRate: Prisma.Decimal | null) {
  const ids = accounts.map(a => a.id);
  const groups = ids.length ? await db.transaction.groupBy({
    by: ['accountId', 'direction'], where: { accountId: { in: ids }, status: 'POSTED', currency: 'INR', OR: [{ account: { product: { type: { notIn: ['SAVINGS','CURRENT','DEBIT_CARD'] } } } }, { source: 'BANK_STATEMENT' }] },
    _sum: { amount: true }, _max: { timestamp: true },
  }) : [];
  const totals = new Map<number, LedgerTotals>();
  for (const group of groups) {
    const row = totals.get(group.accountId) ?? emptyTotals();
    row[group.direction === 'DEBIT' ? 'debit' : 'credit'] = new Prisma.Decimal(group._sum.amount ?? 0);
    if (group._max.timestamp && (!row.lastTransaction || group._max.timestamp > row.lastTransaction)) row.lastTransaction = group._max.timestamp;
    totals.set(group.accountId, row);
  }
  return new Map(accounts.map(account => [account.id, calculateAccountBalance(account, totals.get(account.id) ?? emptyTotals(), goldRate)]));
}
